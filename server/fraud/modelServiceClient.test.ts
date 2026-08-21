import { describe, expect, it } from "vitest";
import { fetchExternalModelScores } from "./modelServiceClient";

describe("external model service fallback", () => {
  it("returns null when no external model endpoint is configured", async () => {
    const previous = process.env.MODEL_SERVICE_URL;
    delete process.env.MODEL_SERVICE_URL;
    const result = await fetchExternalModelScores(
      { transactionId: "txn_model_fallback", timestamp: Date.now(), userId: "usr", merchantId: "mrc", amount: 100, currency: "INR", ipAddress: "198.51.100.1", country: "IN", deviceId: "dev", cardToken: "card", paymentMethod: "card", accountAgeDays: 5, isNewDevice: false, scenario: "normal" },
      { userTxCount1m: 1, ipTxCount1m: 1, deviceTxCount1m: 1, merchantTxCount1m: 1, amountVelocity5m: 100, uniqueUsersPerIp: 1, uniqueDevicesPerUser: 1, timeSinceLastTransactionSec: 60, averageTransactionAmount: 100, amountDeviation: 0, countryChange: false, newDevice: false, merchantBaselineTps: 0.1, merchantCurrentTps: 0.1, merchantZScore: 0, merchantEwma: 0.1 },
    );
    expect(result).toBeNull();
    if (previous) process.env.MODEL_SERVICE_URL = previous;
  });

  it("returns null when the configured model endpoint cannot be reached", async () => {
    const previous = process.env.MODEL_SERVICE_URL;
    process.env.MODEL_SERVICE_URL = "http://127.0.0.1:1";
    const result = await fetchExternalModelScores(
      { transactionId: "txn_model_network", timestamp: Date.now(), userId: "usr", merchantId: "mrc", amount: 100, currency: "INR", ipAddress: "198.51.100.1", country: "IN", deviceId: "dev", cardToken: "card", paymentMethod: "card", accountAgeDays: 5, isNewDevice: false, scenario: "normal" },
      { userTxCount1m: 1, ipTxCount1m: 1, deviceTxCount1m: 1, merchantTxCount1m: 1, amountVelocity5m: 100, uniqueUsersPerIp: 1, uniqueDevicesPerUser: 1, timeSinceLastTransactionSec: 60, averageTransactionAmount: 100, amountDeviation: 0, countryChange: false, newDevice: false, merchantBaselineTps: 0.1, merchantCurrentTps: 0.1, merchantZScore: 0, merchantEwma: 0.1 },
    );
    expect(result).toBeNull();
    if (previous) process.env.MODEL_SERVICE_URL = previous;
    else delete process.env.MODEL_SERVICE_URL;
  });
});
