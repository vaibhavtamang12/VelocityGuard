import { describe, expect, it, vi } from "vitest";

vi.mock("../_core/llm", () => ({
  listLLMModels: vi.fn().mockRejectedValue(new Error("LLM unavailable")),
  invokeLLM: vi.fn(),
}));

import { generateEvidenceBoundExplanation } from "./explanation";

describe("explanation adapter degradation", () => {
  it("returns an evidence-bounded deterministic explanation when the LLM adapter fails", async () => {
    const result = await generateEvidenceBoundExplanation(
      { riskScore: 91, riskLevel: "BLOCK", signals: ["IP issued 50 transactions in 60 seconds."], ruleTriggers: [], modelScores: { anomalyScore: 80, fraudProbability: 90, behavioralScore: 70, geoDeviceScore: 30, clusterScore: 40 } },
      { merchantId: "mrc_test", state: "TEMPORARY BLOCK", active: true, changedAt: Date.now(), reason: "Critical pattern" },
    );
    expect(result.evidenceOnly).toBe(true);
    expect(result.analystExplanation).toContain("91/100");
    expect(result.analystExplanation).toContain("BLOCK");
  });
});
