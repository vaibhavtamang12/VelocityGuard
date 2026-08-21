export const SEVERITY_LEVELS = ["LOW", "HIGH", "CRITICAL"] as const;
export const DECISION_LEVELS = ["ALLOW", "MONITOR", "STEP_UP", "BLOCK"] as const;
export const CIRCUIT_BREAKER_STATES = [
  "ALLOW",
  "SPIKE DETECTED",
  "RISK EVAL",
  "CRITICAL",
  "TEMPORARY BLOCK",
  "MONITOR",
  "RECOVERY",
] as const;
export const GRAPH_NODE_TYPES = ["User", "IP", "Device", "Card", "Merchant"] as const;

export type Severity = (typeof SEVERITY_LEVELS)[number];
export type Decision = (typeof DECISION_LEVELS)[number];
export type CircuitBreakerState = (typeof CIRCUIT_BREAKER_STATES)[number];
export type GraphNodeType = (typeof GRAPH_NODE_TYPES)[number];
export type AttackScenario = "normal" | "card_testing" | "flash_sale";

export type TransactionEvent = {
  transactionId: string;
  timestamp: number;
  userId: string;
  merchantId: string;
  amount: number;
  currency: "INR";
  ipAddress: string;
  country: string;
  deviceId: string;
  cardToken: string;
  paymentMethod: "card" | "upi" | "wallet";
  accountAgeDays: number;
  isNewDevice: boolean;
  scenario: AttackScenario;
};

export type FeatureVector = {
  userTxCount1m: number;
  ipTxCount1m: number;
  deviceTxCount1m: number;
  merchantTxCount1m: number;
  amountVelocity5m: number;
  uniqueUsersPerIp: number;
  uniqueDevicesPerUser: number;
  timeSinceLastTransactionSec: number;
  averageTransactionAmount: number;
  amountDeviation: number;
  countryChange: boolean;
  newDevice: boolean;
  merchantBaselineTps: number;
  merchantCurrentTps: number;
  merchantZScore: number;
  merchantEwma: number;
};

export type RuleTrigger = {
  ruleId: string;
  triggered: boolean;
  score: number;
  reason: string;
};

export type SpikeAlert = {
  merchantId: string;
  baselineTps: number;
  currentTps: number;
  spikeMultiplier: number;
  zScore: number;
  severity: Severity;
};

export type ModelScores = {
  anomalyScore: number;
  fraudProbability: number;
  behavioralScore: number;
  geoDeviceScore: number;
  clusterScore: number;
};

export type RiskAssessment = {
  riskScore: number;
  riskLevel: Decision;
  signals: string[];
  ruleTriggers: RuleTrigger[];
  modelScores: ModelScores;
  spike?: SpikeAlert;
};

export type CircuitBreaker = {
  merchantId: string;
  state: CircuitBreakerState;
  active: boolean;
  cooldownEndsAt?: number;
  reason?: string;
  changedAt: number;
};

export type IncidentExplanation = {
  analystExplanation: string;
  incidentSummary: string;
  recommendedResponse: string;
  evidenceOnly: true;
};

export type IncidentRecord = {
  id: string;
  createdAt: number;
  merchantId: string;
  severity: Severity;
  title: string;
  risk: RiskAssessment;
  circuitBreaker: CircuitBreaker;
  explanation: IncidentExplanation;
  relatedEntities: Array<{ type: GraphNodeType; id: string }>;
  suspiciousTransactions: number;
};

export type ThreatFeedItem = {
  transaction: TransactionEvent;
  risk: RiskAssessment;
  decision: Decision;
  processedAt: number;
};

export type GraphNode = { id: string; label: string; type: GraphNodeType; risk: number };
export type GraphEdge = { source: string; target: string; relation: string; weight: number };

export type DashboardSnapshot = {
  generatedAt: number;
  totals: { transactions: number; tps: number; fraudDetected: number; blocked: number; activeIncidents: number };
  transactionSeries: Array<{ timestamp: number; current: number; baseline: number; spike?: Severity }>;
  riskSeries: Array<{ timestamp: number; risk: number; blocked: boolean }>;
  threatFeed: ThreatFeedItem[];
  incidents: IncidentRecord[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  circuitBreakers: CircuitBreaker[];
};

export type RuleThresholds = {
  userTxPerMinute: number;
  ipTxPerMinute: number;
  deviceTxPerMinute: number;
  merchantTxPerMinute: number;
  uniqueUsersPerIp: number;
  spikeZScoreHigh: number;
  spikeZScoreCritical: number;
  spikeMultiplierHigh: number;
  spikeMultiplierCritical: number;
};

export const DEFAULT_RULE_THRESHOLDS: RuleThresholds = {
  userTxPerMinute: 10,
  ipTxPerMinute: 35,
  deviceTxPerMinute: 18,
  merchantTxPerMinute: 90,
  uniqueUsersPerIp: 8,
  spikeZScoreHigh: 2.3,
  spikeZScoreCritical: 3.5,
  spikeMultiplierHigh: 3,
  spikeMultiplierCritical: 6,
};
