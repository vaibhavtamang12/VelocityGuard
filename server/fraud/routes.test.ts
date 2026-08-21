import { describe, expect, it } from "vitest";
import { transactionEventSchema } from "./validation";

describe("prediction request contract", () => {
  const validEvent = {
    transactionId: "txn_contract_0001",
    timestamp: Date.now(),
    userId: "usr_contract",
    merchantId: "mrc_contract",
    amount: 1250,
    currency: "INR",
    ipAddress: "198.51.100.24",
    country: "IN",
    deviceId: "dev_contract",
    cardToken: "card_contract",
    paymentMethod: "card",
    accountAgeDays: 90,
    isNewDevice: false,
    scenario: "normal",
  };

  it("accepts the POST /predict event contract", () => {
    expect(transactionEventSchema.safeParse(validEvent).success).toBe(true);
  });

  it("rejects invalid currency and unbounded values", () => {
    expect(transactionEventSchema.safeParse({ ...validEvent, currency: "USD" }).success).toBe(false);
    expect(transactionEventSchema.safeParse({ ...validEvent, amount: -1 }).success).toBe(false);
  });
});
