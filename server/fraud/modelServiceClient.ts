import type { FeatureVector, TransactionEvent } from "../../shared/fraud";

export type ExternalModelResult = { anomaly_score: number; fraud_probability: number; source: string };

export async function fetchExternalModelScores(event: TransactionEvent, features: FeatureVector): Promise<ExternalModelResult | null> {
  const baseUrl = process.env.MODEL_SERVICE_URL;
  if (!baseUrl) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 800);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/predict`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: event.amount,
        user_tx_count_1m: features.userTxCount1m,
        ip_tx_count_1m: features.ipTxCount1m,
        device_tx_count_1m: features.deviceTxCount1m,
        amount_deviation: features.amountDeviation,
        time_since_last_transaction_sec: features.timeSinceLastTransactionSec,
        account_age_days: event.accountAgeDays,
        new_device: features.newDevice,
        country_change: features.countryChange,
        cluster_score: 0,
      }),
    });
    if (!response.ok) return null;
    const payload = await response.json() as ExternalModelResult;
    return Number.isFinite(payload.anomaly_score) && Number.isFinite(payload.fraud_probability) ? payload : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
