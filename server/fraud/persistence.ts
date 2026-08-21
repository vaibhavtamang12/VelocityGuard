import { createHash } from "node:crypto";
import { auditLogs, circuitBreakers, transactions } from "../../drizzle/schema";
import type { CircuitBreaker, FeatureVector, RiskAssessment, TransactionEvent } from "../../shared/fraud";
import { getDb } from "../db";

const pseudonymise = (value: string) => createHash("sha256").update(value).digest("hex");

export async function persistProcessedTransaction(event: TransactionEvent, features: FeatureVector, risk: RiskAssessment, breaker: CircuitBreaker) {
  try {
    const db = await getDb();
    if (!db) return;
    await db.insert(transactions).values({
      transactionId: event.transactionId,
      timestampMs: String(event.timestamp),
      userId: event.userId,
      merchantId: event.merchantId,
      amountPaise: Math.round(event.amount * 100),
      currency: event.currency,
      ipHash: pseudonymise(event.ipAddress),
      country: event.country,
      deviceId: event.deviceId,
      cardToken: event.cardToken,
      paymentMethod: event.paymentMethod,
      scenario: event.scenario,
      riskScore: risk.riskScore,
      decision: risk.riskLevel,
      featureJson: features,
    });
    await db.insert(circuitBreakers).values({
      merchantId: breaker.merchantId,
      state: breaker.state,
      active: breaker.active ? 1 : 0,
      cooldownEndsAtMs: breaker.cooldownEndsAt ? String(breaker.cooldownEndsAt) : null,
      reason: breaker.reason ?? null,
    }).onDuplicateKeyUpdate({
      set: {
        state: breaker.state,
        active: breaker.active ? 1 : 0,
        cooldownEndsAtMs: breaker.cooldownEndsAt ? String(breaker.cooldownEndsAt) : null,
        reason: breaker.reason ?? null,
      },
    });
    await db.insert(auditLogs).values({
      eventType: "RISK_DECISION",
      entityType: "transaction",
      entityId: event.transactionId,
      payloadJson: { riskScore: risk.riskScore, decision: risk.riskLevel, signals: risk.signals, circuitBreakerState: breaker.state },
    });
  } catch (error) {
    // Detection must remain available even when persistence is degraded.
    console.warn("[FraudPersistence] Record not persisted; protective controls continue.", error instanceof Error ? error.message : String(error));
  }
}

export async function persistCircuitBreakerTransition(previous: CircuitBreaker | undefined, next: CircuitBreaker) {
  if (previous?.state === next.state && previous.active === next.active) return;
  try {
    const db = await getDb();
    if (!db) return;
    await db.insert(auditLogs).values({
      eventType: "CIRCUIT_BREAKER_TRANSITION",
      entityType: "merchant",
      entityId: next.merchantId,
      payloadJson: { from: previous?.state ?? "INITIAL", to: next.state, active: next.active, reason: next.reason, changedAt: next.changedAt },
    });
  } catch (error) {
    console.warn("[FraudPersistence] Breaker audit not persisted; protective controls continue.", error instanceof Error ? error.message : String(error));
  }
}
