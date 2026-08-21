import { z } from "zod";

export const transactionEventSchema = z.object({
  transactionId: z.string().min(6).max(80),
  timestamp: z.number().int().positive(),
  userId: z.string().min(1).max(80),
  merchantId: z.string().min(1).max(80),
  amount: z.number().positive().max(10_000_000),
  currency: z.literal("INR"),
  ipAddress: z.string().min(7).max(64),
  country: z.string().length(2),
  deviceId: z.string().min(1).max(80),
  cardToken: z.string().min(1).max(80),
  paymentMethod: z.enum(["card", "upi", "wallet"]),
  accountAgeDays: z.number().int().min(0).max(20_000),
  isNewDevice: z.boolean(),
  scenario: z.enum(["normal", "card_testing", "flash_sale"]),
});

export const scenarioSchema = z.object({
  scenario: z.enum(["normal", "card_testing", "flash_sale"]),
  count: z.number().int().min(1).max(250).optional(),
});
