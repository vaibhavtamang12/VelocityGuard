import type { CircuitBreaker, IncidentExplanation, RiskAssessment } from "../../shared/fraud";
import { invokeLLM, listLLMModels } from "../_core/llm";

export function renderEvidenceBoundExplanation(risk: RiskAssessment, breaker: CircuitBreaker): IncidentExplanation {
  const evidence = risk.signals.length ? risk.signals.join(" ") : "No high-risk signals were triggered.";
  return {
    analystExplanation: `The deterministic risk engine assigned ${risk.riskScore}/100 and selected ${risk.riskLevel}. Evidence: ${evidence}`,
    incidentSummary: `Risk ${risk.riskScore}/100 with ${risk.ruleTriggers.filter(rule => rule.triggered).length} triggered controls. Circuit breaker state: ${breaker.state}.`,
    recommendedResponse: risk.riskLevel === "BLOCK" ? "Maintain the temporary block, preserve the audit record, and require step-up verification before recovery." : risk.riskLevel === "STEP_UP" ? "Require step-up verification and keep the merchant under heightened monitoring." : "Continue monitoring the observed signals.",
    evidenceOnly: true,
  };
}

export async function generateEvidenceBoundExplanation(risk: RiskAssessment, breaker: CircuitBreaker): Promise<IncidentExplanation> {
  const fallback = renderEvidenceBoundExplanation(risk, breaker);
  try {
    const catalog = await listLLMModels();
    const model = catalog.data.find(candidate => candidate.id.includes("mini"))?.id ?? catalog.data[0]?.id;
    if (!model) return fallback;
    const evidence = JSON.stringify({ riskScore: risk.riskScore, decision: risk.riskLevel, signals: risk.signals, circuitBreakerState: breaker.state });
    const response = await invokeLLM({
      model,
      messages: [
        { role: "system", content: "You are an incident explanation layer, never a fraud decision-maker. Use only supplied evidence. Do not claim certainty or introduce facts. Return concise JSON exactly matching the requested schema." },
        { role: "user", content: `Create analyst explanation, incident summary, and recommended response. Do not alter this decision or score: ${evidence}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "incident_explanation",
          strict: true,
          schema: {
            type: "object",
            properties: { analystExplanation: { type: "string" }, incidentSummary: { type: "string" }, recommendedResponse: { type: "string" } },
            required: ["analystExplanation", "incidentSummary", "recommendedResponse"],
            additionalProperties: false,
          },
        },
      },
    });
    const content = response.choices[0]?.message.content;
    if (!content || typeof content !== "string") return fallback;
    const parsed = JSON.parse(content) as Omit<IncidentExplanation, "evidenceOnly">;
    return { ...parsed, evidenceOnly: true };
  } catch {
    return fallback;
  }
}
