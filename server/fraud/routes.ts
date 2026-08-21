import type { Express, Request, Response } from "express";
import { fraudEngine } from "./engine";
import { scenarioSchema, transactionEventSchema } from "./validation";
import { sdk } from "../_core/sdk";

function sendSafeError(res: Response, error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : "Unknown error";
  return res.status(status).json({ error: message, timestamp: Date.now() });
}

export function registerFraudRoutes(app: Express) {
  app.get("/health", (_req, res) => {
    const metrics = fraudEngine.metrics();
    res.json({ ok: true, services: { featureState: "ready", riskEngine: "ready", anomalyModel: metrics.modelHealth.anomaly ? "ready" : "degraded", supervisedModel: metrics.modelHealth.supervised ? "ready" : "degraded" } });
  });

  app.post("/predict", async (req, res) => {
    const parsed = transactionEventSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid transaction payload", issues: parsed.error.flatten() });
    try {
      return res.json(await fraudEngine.getPredictionWithModels(parsed.data));
    } catch (error) {
      return sendSafeError(res, error);
    }
  });

  app.get("/metrics", (_req, res) => {
    const metrics = fraudEngine.metrics();
    res.type("text/plain").send([
      "# HELP events_processed_total Total transaction events processed by the fraud engine.",
      "# TYPE events_processed_total counter",
      `events_processed_total ${metrics.eventsProcessed}`,
      "# HELP fraud_detected_total Total elevated-risk events detected.",
      "# TYPE fraud_detected_total counter",
      `fraud_detected_total ${metrics.fraudDetected}`,
      "# HELP transactions_blocked_total Total transactions receiving BLOCK decisions.",
      "# TYPE transactions_blocked_total counter",
      `transactions_blocked_total ${metrics.transactionsBlocked}`,
      "# HELP active_circuit_breakers Active merchant circuit breakers.",
      "# TYPE active_circuit_breakers gauge",
      `active_circuit_breakers ${metrics.activeCircuitBreakers}`,
      "# HELP risk_score_average Average observed hybrid risk score.",
      "# TYPE risk_score_average gauge",
      `risk_score_average ${metrics.averageRisk.toFixed(2)}`,
    ].join("\n"));
  });

  app.post("/api/demo/scenario", (req, res) => {
    const parsed = scenarioSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid demo scenario" });
    try {
      const results = fraudEngine.runScenario(parsed.data.scenario, parsed.data.count);
      return res.json({ ok: true, processed: results.length, snapshot: fraudEngine.snapshot() });
    } catch (error) {
      return sendSafeError(res, error);
    }
  });

  app.post("/api/scheduled/simulate", async (req: Request, res: Response) => {
    try {
      const user = await sdk.authenticateRequest(req);
      if (!user.isCron || !user.taskUid) return res.status(403).json({ error: "cron-only" });
      const parsed = scenarioSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "Invalid scheduled payload" });
      const results = fraudEngine.runScenario(parsed.data.scenario, parsed.data.count);
      return res.json({ ok: true, taskUid: user.taskUid, processed: results.length, totals: fraudEngine.snapshot().totals });
    } catch (error) {
      return sendSafeError(res, error);
    }
  });
}
