import { describe, expect, it } from "vitest";
import { FraudEngine } from "./engine";
import { renderEvidenceBoundExplanation } from "./explanation";

describe("FraudEngine", () => {
  it("processes baseline traffic with graph relationships in the required node order", () => {
    const engine = new FraudEngine();
    engine.reset();
    const snapshot = engine.snapshot();
    const edgeTypes = snapshot.graph.edges.map(edge => edge.relation);
    expect(snapshot.totals.transactions).toBeGreaterThan(0);
    expect(edgeTypes).toContain("USES_IP");
    expect(edgeTypes).toContain("SEEN_ON_DEVICE");
    expect(edgeTypes).toContain("PRESENTS_CARD");
    expect(edgeTypes).toContain("PAYS_MERCHANT");
  });

  it("detects card testing through explainable velocity signals", () => {
    const engine = new FraudEngine();
    engine.reset();
    const results = engine.runScenario("card_testing", 32, Date.now(), 200);
    const last = results.at(-1)!;
    expect(last.risk.ruleTriggers.some(rule => rule.ruleId === "velocity.user_1m" && rule.triggered)).toBe(true);
    expect(last.risk.signals.some(signal => signal.includes("transactions in 60 seconds"))).toBe(true);
    expect(["MONITOR", "STEP_UP", "BLOCK"]).toContain(last.decision);
  });

  it("uses an EWMA-derived baseline and z-score to create a critical flash-sale incident", () => {
    const engine = new FraudEngine();
    engine.reset();
    engine.runScenario("flash_sale", 140, Date.now(), 150);
    const snapshot = engine.snapshot();
    const incident = snapshot.incidents.find(candidate => candidate.merchantId === "mrc_flash");
    expect(incident).toBeDefined();
    expect(incident?.severity).toBe("CRITICAL");
    expect(incident?.risk.spike?.baselineTps).toBeGreaterThan(0);
    expect(incident?.risk.spike?.zScore).toBeGreaterThan(0);
    expect(incident?.circuitBreaker.state).toBe("TEMPORARY BLOCK");
  });

  it("moves a blocked merchant through monitor, recovery, and allow lifecycle states", () => {
    const engine = new FraudEngine();
    engine.reset();
    engine.runScenario("flash_sale", 140, Date.now(), 150);
    let breaker = engine.snapshot().circuitBreakers.find(candidate => candidate.merchantId === "mrc_flash")!;
    expect(breaker.state).toBe("TEMPORARY BLOCK");
    engine.advanceLifecycle((breaker.cooldownEndsAt ?? Date.now()) + 1);
    breaker = engine.snapshot().circuitBreakers.find(candidate => candidate.merchantId === "mrc_flash")!;
    expect(breaker.state).toBe("MONITOR");
    engine.advanceLifecycle((breaker.cooldownEndsAt ?? Date.now()) + 1);
    breaker = engine.snapshot().circuitBreakers.find(candidate => candidate.merchantId === "mrc_flash")!;
    expect(breaker.state).toBe("RECOVERY");
    engine.advanceLifecycle((breaker.cooldownEndsAt ?? Date.now()) + 1);
    breaker = engine.snapshot().circuitBreakers.find(candidate => candidate.merchantId === "mrc_flash")!;
    expect(breaker.state).toBe("ALLOW");
    expect(engine.getBreakerAudit("mrc_flash").map(entry => entry.to)).toEqual(expect.arrayContaining(["SPIKE DETECTED", "RISK EVAL", "CRITICAL", "TEMPORARY BLOCK", "MONITOR", "RECOVERY", "ALLOW"]));
  });

  it("retains deterministic protection when external model flags are unavailable", () => {
    const engine = new FraudEngine();
    engine.reset();
    engine.setModelHealth({ anomaly: false, supervised: false, explanation: false });
    const result = engine.runScenario("card_testing", 32, Date.now(), 200).at(-1)!;
    expect(result.risk.modelScores.anomalyScore).toBe(0);
    expect(result.risk.modelScores.fraudProbability).toBe(0);
    expect(result.risk.signals).toContain("Anomaly model unavailable; deterministic protections remained active.");
    expect(result.risk.ruleTriggers.some(rule => rule.triggered)).toBe(true);
  });

  it("keeps analyst explanations downstream of a pre-computed decision", () => {
    const engine = new FraudEngine();
    engine.reset();
    const result = engine.runScenario("card_testing", 20, Date.now(), 150).at(-1)!;
    const breaker = engine.snapshot().circuitBreakers.find(candidate => candidate.merchantId === result.transaction.merchantId)!;
    const explanation = renderEvidenceBoundExplanation(result.risk, breaker);
    expect(explanation.evidenceOnly).toBe(true);
    expect(explanation.analystExplanation).toContain(String(result.risk.riskScore));
    expect(explanation.analystExplanation).toContain(result.risk.riskLevel);
  });
});
