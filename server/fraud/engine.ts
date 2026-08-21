import { nanoid } from "nanoid";
import {
  CIRCUIT_BREAKER_STATES,
  DEFAULT_RULE_THRESHOLDS,
  type AttackScenario,
  type CircuitBreaker,
  type DashboardSnapshot,
  type Decision,
  type FeatureVector,
  type GraphEdge,
  type GraphNode,
  type IncidentRecord,
  type ModelScores,
  type RiskAssessment,
  type RuleThresholds,
  type RuleTrigger,
  type Severity,
  type SpikeAlert,
  type ThreatFeedItem,
  type TransactionEvent,
} from "../../shared/fraud";
import { renderEvidenceBoundExplanation } from "./explanation";
import { persistCircuitBreakerTransition, persistProcessedTransaction } from "./persistence";
import { fetchExternalModelScores } from "./modelServiceClient";

const minute = 60_000;
const fiveMinutes = minute * 5;
const cooldownMs = minute * 2;
const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const hash = (value: string) => value.split("").reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) >>> 0, 7);
const choose = <T,>(values: readonly T[], seed: number) => values[Math.abs(seed) % values.length]!;

type ModelHealth = { anomaly: boolean; supervised: boolean; explanation: boolean };

export class FraudEngine {
  private events: TransactionEvent[] = [];
  private feed: ThreatFeedItem[] = [];
  private incidents: IncidentRecord[] = [];
  private breakers = new Map<string, CircuitBreaker>();
  private breakerAudit: Array<{ merchantId: string; from: string; to: string; changedAt: number }> = [];
  private graphEdges = new Map<string, GraphEdge>();
  private merchantEwmas = new Map<string, number>();
  private merchantBaselineSamples = new Map<string, number>();
  private modelHealth: ModelHealth = { anomaly: true, supervised: true, explanation: true };
  private processed = 0;
  private fraudDetected = 0;
  private blocked = 0;
  private ruleThresholds: RuleThresholds = { ...DEFAULT_RULE_THRESHOLDS };

  reset() {
    this.events = [];
    this.feed = [];
    this.incidents = [];
    this.breakers.clear();
    this.breakerAudit = [];
    this.graphEdges.clear();
    this.merchantEwmas.clear();
    this.merchantBaselineSamples.clear();
    this.processed = 0;
    this.fraudDetected = 0;
    this.blocked = 0;
    this.ruleThresholds = { ...DEFAULT_RULE_THRESHOLDS };
    const now = Date.now();
    this.runScenario("normal", 72, now - 180_000, 950);
  }

  setThresholds(next: Partial<RuleThresholds>) {
    this.ruleThresholds = { ...this.ruleThresholds, ...next };
    return this.ruleThresholds;
  }

  setModelHealth(next: Partial<ModelHealth>) {
    this.modelHealth = { ...this.modelHealth, ...next };
    return this.modelHealth;
  }

  advanceLifecycle(now: number) {
    this.prune(now);
    return Array.from(this.breakers.values());
  }

  getBreakerAudit(merchantId?: string) {
    return merchantId ? this.breakerAudit.filter(entry => entry.merchantId === merchantId) : this.breakerAudit;
  }

  runScenario(scenario: AttackScenario, count = scenario === "flash_sale" ? 140 : scenario === "card_testing" ? 32 : 18, baseTime = Date.now(), spacingMs = 350) {
    const results: ThreatFeedItem[] = [];
    for (let index = 0; index < count; index += 1) {
      const event = this.createEvent(scenario, index, baseTime + index * spacingMs);
      results.push(this.process(event));
    }
    return results;
  }

  process(event: TransactionEvent): ThreatFeedItem {
    this.prune(event.timestamp);
    this.events.push(event);
    this.updateGraph(event);
    const features = this.features(event);
    const rules = this.evaluateRules(features);
    const spike = this.detectSpike(event, features);
    const modelScores = this.modelScores(event, features, spike);
    const risk = this.assessRisk(features, rules, modelScores, spike);
    const breaker = this.advanceBreaker(event.merchantId, risk, spike, event.timestamp);
    const item: ThreatFeedItem = { transaction: event, risk, decision: risk.riskLevel, processedAt: Date.now() };
    void persistProcessedTransaction(event, features, risk, breaker);
    this.feed.unshift(item);
    this.feed = this.feed.slice(0, 80);
    this.processed += 1;
    if (risk.riskLevel !== "ALLOW") this.fraudDetected += 1;
    if (risk.riskLevel === "BLOCK") this.blocked += 1;
    if (spike?.severity === "CRITICAL" || risk.riskLevel === "BLOCK") this.createIncident(event, risk, breaker, spike);
    return item;
  }

  getPrediction(event: TransactionEvent) {
    const result = this.process(event);
    return {
      fraud_probability: result.risk.modelScores.fraudProbability / 100,
      anomaly_score: result.risk.modelScores.anomalyScore,
      riskScore: result.risk.riskScore,
      decision: result.decision,
      signals: result.risk.signals,
      circuitBreaker: this.breakers.get(event.merchantId),
    };
  }

  async getPredictionWithModels(event: TransactionEvent) {
    const result = this.process(event);
    const features = this.features(event);
    const external = await fetchExternalModelScores(event, features);
    return {
      fraud_probability: external?.fraud_probability ?? result.risk.modelScores.fraudProbability / 100,
      anomaly_score: external?.anomaly_score ?? result.risk.modelScores.anomalyScore,
      model_source: external?.source ?? "degraded-local-fallback",
      riskScore: result.risk.riskScore,
      decision: result.decision,
      signals: result.risk.signals,
      circuitBreaker: this.breakers.get(event.merchantId),
    };
  }

  snapshot(): DashboardSnapshot {
    const latest = this.events.at(-1)?.timestamp ?? Date.now();
    const series = Array.from({ length: 14 }, (_, index) => {
      const end = latest - (13 - index) * 10_000;
      const start = end - 10_000;
      const previousStart = start - 60_000;
      const current = this.events.filter(event => event.timestamp > start && event.timestamp <= end).length;
      const baselineEvents = this.events.filter(event => event.timestamp > previousStart && event.timestamp <= start).length;
      const baseline = Math.max(1, Math.round(baselineEvents / 6));
      const spike = current >= baseline * this.ruleThresholds.spikeMultiplierCritical ? "CRITICAL" : current >= baseline * this.ruleThresholds.spikeMultiplierHigh ? "HIGH" : undefined;
      return { timestamp: end, current, baseline, spike: spike as Severity | undefined };
    });
    const riskSeries = this.feed.slice(0, 28).reverse().map(item => ({ timestamp: item.transaction.timestamp, risk: item.risk.riskScore, blocked: item.decision === "BLOCK" }));
    return {
      generatedAt: Date.now(),
      totals: {
        transactions: this.processed,
        tps: Number((this.events.filter(event => event.timestamp > latest - 10_000).length / 10).toFixed(1)),
        fraudDetected: this.fraudDetected,
        blocked: this.blocked,
        activeIncidents: this.incidents.filter(incident => incident.circuitBreaker.active).length,
      },
      transactionSeries: series,
      riskSeries,
      threatFeed: this.feed,
      incidents: this.incidents,
      graph: this.graph(),
      circuitBreakers: Array.from(this.breakers.values()),
    };
  }

  metrics() {
    const snapshot = this.snapshot();
    return {
      eventsProcessed: this.processed,
      fraudDetected: this.fraudDetected,
      transactionsBlocked: this.blocked,
      activeCircuitBreakers: snapshot.circuitBreakers.filter(breaker => breaker.active).length,
      averageRisk: snapshot.riskSeries.length ? snapshot.riskSeries.reduce((sum, value) => sum + value.risk, 0) / snapshot.riskSeries.length : 0,
      modelHealth: this.modelHealth,
    };
  }

  async enrichIncident(
    incidentId: string,
    enrich: (risk: RiskAssessment, breaker: CircuitBreaker) => Promise<IncidentRecord["explanation"]>,
  ) {
    const incident = this.incidents.find(candidate => candidate.id === incidentId);
    if (!incident) throw new Error("Incident not found");
    incident.explanation = await enrich(incident.risk, incident.circuitBreaker);
    return incident;
  }

  private createEvent(scenario: AttackScenario, index: number, timestamp: number): TransactionEvent {
    const seed = hash(`${scenario}-${index}-${timestamp}`);
    const users = ["usr_ava", "usr_kabir", "usr_meera", "usr_isha", "usr_rohan", "usr_neel"];
    const merchants = ["mrc_studio", "mrc_market", "mrc_travel", "mrc_flash"];
    const countries = ["IN", "IN", "IN", "SG", "AE"];
    const normal = {
      userId: choose(users, seed), merchantId: choose(merchants, seed >> 2), ipAddress: `103.28.14.${(seed % 180) + 10}`,
      deviceId: `dev_${choose(users, seed)}_${seed % 3}`, cardToken: `card_${seed % 50}`, country: choose(countries, seed >> 3), amount: 350 + (seed % 6400), isNewDevice: seed % 13 === 0,
    };
    if (scenario === "card_testing") {
      return this.makeEvent({ ...normal, userId: "usr_target", merchantId: "mrc_market", ipAddress: "185.199.108.42", deviceId: "dev_automation_7", cardToken: `card_probe_${index % 23}`, country: "IN", amount: 9 + (index % 5) * 3, isNewDevice: index === 0 }, scenario, timestamp);
    }
    if (scenario === "flash_sale") {
      return this.makeEvent({ ...normal, userId: `usr_flash_${index % 45}`, merchantId: "mrc_flash", ipAddress: `45.77.13.${index % 14}`, deviceId: `dev_flash_${index % 20}`, cardToken: `card_flash_${index % 70}`, country: choose(["IN", "IN", "SG", "AE"], index), amount: 899 + (index % 11) * 120, isNewDevice: index % 7 === 0 }, scenario, timestamp);
    }
    return this.makeEvent(normal, scenario, timestamp);
  }

  private makeEvent(source: Pick<TransactionEvent, "userId" | "merchantId" | "ipAddress" | "deviceId" | "cardToken" | "country" | "amount" | "isNewDevice">, scenario: AttackScenario, timestamp: number): TransactionEvent {
    return { transactionId: `txn_${nanoid(12)}`, timestamp, currency: "INR", paymentMethod: "card", accountAgeDays: source.userId === "usr_target" ? 9 : 120 + (hash(source.userId) % 850), scenario, ...source };
  }

  private prune(now: number) {
    const earliest = now - fiveMinutes * 3;
    this.events = this.events.filter(event => event.timestamp >= earliest);
    for (const [merchantId, breaker] of Array.from(this.breakers.entries())) {
      if (!breaker.cooldownEndsAt || now < breaker.cooldownEndsAt) continue;
      if (breaker.state === "TEMPORARY BLOCK") {
        this.transitionBreaker({ ...breaker, state: "MONITOR", active: false, cooldownEndsAt: now + cooldownMs / 2, changedAt: now, reason: "Temporary block expired; monitoring the merchant during a guarded cooldown." });
      } else if (breaker.state === "MONITOR") {
        this.transitionBreaker({ ...breaker, state: "RECOVERY", active: false, cooldownEndsAt: now + cooldownMs / 2, changedAt: now, reason: "Monitoring period passed without a new critical signal; recovery observation started." });
      } else if (breaker.state === "RECOVERY") {
        this.transitionBreaker({ ...breaker, state: "ALLOW", active: false, cooldownEndsAt: undefined, changedAt: now, reason: "Recovery observation completed; normal processing restored." });
      }
    }
  }

  private features(event: TransactionEvent): FeatureVector {
    const since = (duration: number, predicate: (candidate: TransactionEvent) => boolean) => this.events.filter(candidate => candidate.timestamp >= event.timestamp - duration && predicate(candidate));
    const userEvents = since(minute, candidate => candidate.userId === event.userId);
    const ipEvents = since(minute, candidate => candidate.ipAddress === event.ipAddress);
    const deviceEvents = since(minute, candidate => candidate.deviceId === event.deviceId);
    const merchantEvents = since(minute, candidate => candidate.merchantId === event.merchantId);
    const userFiveMin = since(fiveMinutes, candidate => candidate.userId === event.userId);
    const previous = this.events.filter(candidate => candidate.userId === event.userId && candidate.transactionId !== event.transactionId).at(-1);
    const knownCountries = this.events.filter(candidate => candidate.userId === event.userId && candidate.transactionId !== event.transactionId).map(candidate => candidate.country);
    const knownDevices = new Set(this.events.filter(candidate => candidate.userId === event.userId).map(candidate => candidate.deviceId));
    const averageTransactionAmount = userFiveMin.length ? userFiveMin.reduce((sum, candidate) => sum + candidate.amount, 0) / userFiveMin.length : event.amount;
    const amountVelocity5m = userFiveMin.reduce((sum, candidate) => sum + candidate.amount, 0);
    const currentTps = merchantEvents.length / 60;
    const priorMerchant = this.events.filter(candidate => candidate.merchantId === event.merchantId && candidate.timestamp >= event.timestamp - 120_000 && candidate.timestamp < event.timestamp - minute);
    const baselineTps = Math.max(0.02, priorMerchant.length / 60);
    const zScore = (currentTps - baselineTps) / Math.max(0.02, Math.sqrt(baselineTps));
    return {
      userTxCount1m: userEvents.length,
      ipTxCount1m: ipEvents.length,
      deviceTxCount1m: deviceEvents.length,
      merchantTxCount1m: merchantEvents.length,
      amountVelocity5m,
      uniqueUsersPerIp: new Set(ipEvents.map(candidate => candidate.userId)).size,
      uniqueDevicesPerUser: knownDevices.size,
      timeSinceLastTransactionSec: previous ? Math.max(0, (event.timestamp - previous.timestamp) / 1000) : 9_999,
      averageTransactionAmount,
      amountDeviation: Math.abs(event.amount - averageTransactionAmount) / Math.max(1, averageTransactionAmount),
      countryChange: knownCountries.length > 0 && !knownCountries.includes(event.country),
      newDevice: event.isNewDevice || !knownDevices.has(event.deviceId),
      merchantBaselineTps: baselineTps,
      merchantCurrentTps: currentTps,
      merchantZScore: zScore,
      merchantEwma: baselineTps * 0.7 + currentTps * 0.3,
    };
  }

  private evaluateRules(features: FeatureVector): RuleTrigger[] {
    const thresholds = this.ruleThresholds;
    const rules: Array<[string, boolean, number, string]> = [
      ["velocity.user_1m", features.userTxCount1m > thresholds.userTxPerMinute, 26, `User issued ${features.userTxCount1m} transactions in 60 seconds.`],
      ["velocity.ip_1m", features.ipTxCount1m > thresholds.ipTxPerMinute, 30, `IP issued ${features.ipTxCount1m} transactions in 60 seconds.`],
      ["velocity.device_1m", features.deviceTxCount1m > thresholds.deviceTxPerMinute, 25, `Device issued ${features.deviceTxCount1m} transactions in 60 seconds.`],
      ["network.ip_accounts", features.uniqueUsersPerIp > thresholds.uniqueUsersPerIp, 34, `IP is associated with ${features.uniqueUsersPerIp} accounts in one minute.`],
      ["behavior.rapid_repeat", features.timeSinceLastTransactionSec < 4, 18, `Transaction followed the prior user event after ${features.timeSinceLastTransactionSec.toFixed(1)} seconds.`],
      ["behavior.new_device", features.newDevice, 14, "Transaction uses a device not established in recent user history."],
      ["geo.country_change", features.countryChange, 16, "Transaction country differs from the recent user profile."],
    ];
    return rules.map(([ruleId, triggered, score, reason]) => ({ ruleId, triggered, score, reason }));
  }

  private detectSpike(event: TransactionEvent, features: FeatureVector): SpikeAlert | undefined {
    const baselineSample = this.events.filter(candidate => candidate.merchantId === event.merchantId && candidate.timestamp >= event.timestamp - 180_000 && candidate.timestamp < event.timestamp - minute);
    const priorEwma = this.merchantEwmas.get(event.merchantId) ?? features.merchantBaselineTps;
    const priorSamples = this.merchantBaselineSamples.get(event.merchantId) ?? 0;
    const alpha = 0.04;
    const updatedEwma = priorEwma * (1 - alpha) + features.merchantCurrentTps * alpha;
    this.merchantEwmas.set(event.merchantId, updatedEwma);
    this.merchantBaselineSamples.set(event.merchantId, priorSamples + 1);
    if (baselineSample.length < 3 || priorSamples < 3) return undefined;
    const ewmaBaseline = Math.max(0.02, priorEwma);
    const multiplier = features.merchantCurrentTps / ewmaBaseline;
    const ewmaZScore = (features.merchantCurrentTps - ewmaBaseline) / Math.max(0.02, Math.sqrt(ewmaBaseline));
    const thresholds = this.ruleThresholds;
    let severity: Severity = "LOW";
    if (multiplier >= thresholds.spikeMultiplierCritical || ewmaZScore >= thresholds.spikeZScoreCritical) severity = "CRITICAL";
    else if (multiplier >= thresholds.spikeMultiplierHigh || ewmaZScore >= thresholds.spikeZScoreHigh) severity = "HIGH";
    if (features.merchantTxCount1m >= thresholds.merchantTxPerMinute * 1.2) severity = "CRITICAL";
    const detected = features.merchantTxCount1m >= thresholds.merchantTxPerMinute || severity !== "LOW";
    return detected ? { merchantId: event.merchantId, baselineTps: Number(ewmaBaseline.toFixed(2)), currentTps: Number(features.merchantCurrentTps.toFixed(2)), spikeMultiplier: Number(multiplier.toFixed(1)), zScore: Number(ewmaZScore.toFixed(2)), severity } : undefined;
  }

  private modelScores(event: TransactionEvent, features: FeatureVector, spike?: SpikeAlert): ModelScores {
    const isolationForestLike = clamp(
      (Math.log1p(features.userTxCount1m) / Math.log(12)) * 26 +
      (Math.log1p(features.ipTxCount1m) / Math.log(36)) * 22 +
      Math.min(1, features.amountDeviation) * 18 +
      (features.newDevice ? 12 : 0) + (features.countryChange ? 12 : 0) + (spike?.severity === "CRITICAL" ? 25 : spike?.severity === "HIGH" ? 12 : 0),
    );
    const supervisedLogit = -4.1 + 0.13 * features.userTxCount1m + 0.08 * features.ipTxCount1m + 0.1 * features.deviceTxCount1m + 1.8 * Math.min(features.amountDeviation, 2) + (features.newDevice ? 0.7 : 0) + (features.countryChange ? 0.8 : 0) + (event.scenario === "card_testing" ? 1.7 : 0) + (event.scenario === "flash_sale" ? 1.3 : 0);
    const fraudProbability = this.modelHealth.supervised ? clamp((1 / (1 + Math.exp(-supervisedLogit))) * 100) : 0;
    const clusterScore = this.clusterScore(event);
    const behavioralScore = clamp(features.amountDeviation * 35 + (features.timeSinceLastTransactionSec < 5 ? 22 : 0) + (features.newDevice ? 18 : 0) + (features.countryChange ? 20 : 0));
    const geoDeviceScore = clamp((features.countryChange ? 55 : 0) + (features.newDevice ? 45 : 0));
    return { anomalyScore: this.modelHealth.anomaly ? isolationForestLike : 0, fraudProbability, behavioralScore, geoDeviceScore, clusterScore };
  }

  private assessRisk(features: FeatureVector, rules: RuleTrigger[], scores: ModelScores, spike?: SpikeAlert): RiskAssessment {
    const velocityScore = clamp(rules.filter(rule => rule.triggered).reduce((sum, rule) => sum + rule.score, 0));
    const weightedScore = velocityScore * 0.27 + scores.anomalyScore * 0.22 + scores.fraudProbability * 0.25 + scores.behavioralScore * 0.13 + scores.geoDeviceScore * 0.06 + scores.clusterScore * 0.07;
    const riskScore = Math.round(clamp(Math.max(weightedScore, spike?.severity === "CRITICAL" ? 91 : 0)));
    const riskLevel: Decision = riskScore >= 80 ? "BLOCK" : riskScore >= 60 ? "STEP_UP" : riskScore >= 30 ? "MONITOR" : "ALLOW";
    const signals = rules.filter(rule => rule.triggered).map(rule => rule.reason);
    if (spike) signals.unshift(`${spike.merchantId} is ${spike.spikeMultiplier}× baseline traffic with ${spike.severity} severity.`);
    if (scores.clusterScore >= 45) signals.push(`The relationship graph indicates coordinated infrastructure with a cluster score of ${scores.clusterScore}.`);
    if (!this.modelHealth.anomaly) signals.push("Anomaly model unavailable; deterministic protections remained active.");
    if (!this.modelHealth.supervised) signals.push("Supervised model unavailable; deterministic protections remained active.");
    return { riskScore, riskLevel, signals, ruleTriggers: rules, modelScores: scores, spike };
  }

  private clusterScore(event: TransactionEvent) {
    const recent = this.events.filter(candidate => candidate.timestamp >= event.timestamp - fiveMinutes);
    const usersPerIp = new Set(recent.filter(candidate => candidate.ipAddress === event.ipAddress).map(candidate => candidate.userId)).size;
    const devicesPerIp = new Set(recent.filter(candidate => candidate.ipAddress === event.ipAddress).map(candidate => candidate.deviceId)).size;
    const cardsPerDevice = new Set(recent.filter(candidate => candidate.deviceId === event.deviceId).map(candidate => candidate.cardToken)).size;
    return Math.round(clamp((usersPerIp - 1) * 7 + (devicesPerIp - 1) * 5 + (cardsPerDevice - 1) * 6));
  }

  private advanceBreaker(merchantId: string, risk: RiskAssessment, spike: SpikeAlert | undefined, now: number) {
    const existing = this.breakers.get(merchantId) ?? { merchantId, state: "ALLOW" as const, active: false, changedAt: now };
    if (existing.active && existing.cooldownEndsAt && now < existing.cooldownEndsAt) return existing;
    if (spike) this.transitionBreaker({ ...existing, state: "SPIKE DETECTED", changedAt: now, reason: `${spike.spikeMultiplier}× merchant traffic baseline.` });
    if (spike || risk.riskLevel === "BLOCK") this.transitionBreaker({ ...existing, state: "RISK EVAL", changedAt: now, reason: "Hybrid decision engine evaluated traffic pattern." });
    if (risk.riskLevel === "BLOCK" || spike?.severity === "CRITICAL") {
      const critical = { merchantId, state: "CRITICAL" as const, active: false, changedAt: now, reason: `Risk score ${risk.riskScore} requires circuit breaker escalation.` };
      this.transitionBreaker(critical);
      const temporaryBlock: CircuitBreaker = { merchantId, state: "TEMPORARY BLOCK", active: true, cooldownEndsAt: now + cooldownMs, changedAt: now, reason: "Critical risk: new activity is rate-limited and step-up verification is required." };
      this.transitionBreaker(temporaryBlock);
      return temporaryBlock;
    }
    if (risk.riskLevel === "STEP_UP" || spike?.severity === "HIGH") {
      const monitor: CircuitBreaker = { merchantId, state: "MONITOR", active: false, changedAt: now, reason: "Elevated pattern retained for live monitoring." };
      this.transitionBreaker(monitor);
      return monitor;
    }
    this.transitionBreaker(existing);
    return existing;
  }

  private transitionBreaker(next: CircuitBreaker) {
    const previous = this.breakers.get(next.merchantId);
    this.breakers.set(next.merchantId, next);
    if (previous?.state !== next.state || previous.active !== next.active) {
      this.breakerAudit.push({ merchantId: next.merchantId, from: previous?.state ?? "INITIAL", to: next.state, changedAt: next.changedAt });
    }
    void persistCircuitBreakerTransition(previous, next);
    return next;
  }

  private createIncident(event: TransactionEvent, risk: RiskAssessment, breaker: CircuitBreaker, spike?: SpikeAlert) {
    const duplicate = this.incidents.find(incident => incident.merchantId === event.merchantId && incident.circuitBreaker.active && incident.createdAt > event.timestamp - minute);
    if (duplicate) return;
    const severity: Severity = spike?.severity ?? "CRITICAL";
    const incident: IncidentRecord = {
      id: `inc_${nanoid(10)}`,
      createdAt: event.timestamp,
      merchantId: event.merchantId,
      severity,
      title: spike ? `${severity} merchant velocity spike` : "Critical coordinated transaction pattern",
      risk,
      circuitBreaker: breaker,
      explanation: renderEvidenceBoundExplanation(risk, breaker),
      relatedEntities: [
        { type: "User", id: event.userId }, { type: "IP", id: event.ipAddress }, { type: "Device", id: event.deviceId }, { type: "Card", id: event.cardToken }, { type: "Merchant", id: event.merchantId },
      ],
      suspiciousTransactions: this.events.filter(candidate => candidate.merchantId === event.merchantId && candidate.timestamp >= event.timestamp - minute).length,
    };
    this.incidents.unshift(incident);
    this.incidents = this.incidents.slice(0, 12);
  }

  private updateGraph(event: TransactionEvent) {
    const chain = [
      [`User:${event.userId}`, `IP:${event.ipAddress}`, "USES_IP"],
      [`IP:${event.ipAddress}`, `Device:${event.deviceId}`, "SEEN_ON_DEVICE"],
      [`Device:${event.deviceId}`, `Card:${event.cardToken}`, "PRESENTS_CARD"],
      [`Card:${event.cardToken}`, `Merchant:${event.merchantId}`, "PAYS_MERCHANT"],
    ] as const;
    for (const [source, target, relation] of chain) {
      const key = `${source}->${target}`;
      const prior = this.graphEdges.get(key);
      this.graphEdges.set(key, { source, target, relation, weight: (prior?.weight ?? 0) + 1 });
    }
  }

  private graph() {
    const edges = Array.from(this.graphEdges.values()).sort((a, b) => b.weight - a.weight).slice(0, 30);
    const nodeIds = new Set(edges.flatMap(edge => [edge.source, edge.target]));
    const nodes: GraphNode[] = Array.from(nodeIds).map(id => {
      const [type, ...parts] = id.split(":");
      return { id, type: type as GraphNode["type"], label: parts.join(":"), risk: this.nodeRisk(id) };
    });
    return { nodes, edges };
  }

  private nodeRisk(nodeId: string) {
    const degree = Array.from(this.graphEdges.values()).filter(edge => edge.source === nodeId || edge.target === nodeId).reduce((sum, edge) => sum + edge.weight, 0);
    return clamp(degree * 7);
  }
}

export const fraudEngine = new FraudEngine();
fraudEngine.reset();
