# VelocityGuard Architecture

VelocityGuard is designed around an evidence-first decision path. The system treats LLM output as a constrained explanation artifact; it never routes enforcement through a language model.

```mermaid
flowchart LR
  S[Replayable Simulator] --> F[Feature State<br/>Velocity Windows]
  F --> R[Configurable Velocity Rules]
  F --> A[Isolation Forest]
  F --> X[XGBoost Classifier]
  F --> G[User → IP → Device → Card → Merchant Graph]
  R --> H[Hybrid Risk Engine]
  A --> H
  X --> H
  G --> H
  H --> C[Circuit Breaker]
  H --> E[Evidence-Bounded Explanation]
  C --> D[SOC Dashboard]
  E --> D
  H --> M[/metrics]
  H --> P[(Audit and Transaction Persistence)]
```

## Decision path

| Layer | Responsibility | Safe-degradation behavior |
| --- | --- | --- |
| Sliding windows | Tracks transaction counts and entity-cardinality windows. | Uses deterministic process-local state for the demo; an external Redis adapter can replace it. |
| Spike detector | Computes merchant throughput against EWMA and rolling z-score baselines. | Falls back to configured merchant-rate rules. |
| Models | Isolation Forest detects unusual feature combinations; XGBoost estimates fraud probability. | The optional model service returns 503 rather than silently inventing output. The hybrid engine retains deterministic controls. |
| Hybrid risk | Bounds composite risk to 0–100 and emits `ALLOW`, `MONITOR`, `STEP_UP`, or `BLOCK`. | Rule, behavioral, geography/device and graph signals remain usable. |
| Circuit breaker | Enforces merchant-level `TEMPORARY BLOCK` and guarded recovery. | Fail-safe block logic remains local to the decision engine. |
| Explanation | Converts already-computed evidence to analyst language. | A deterministic evidence template is used if the LLM is unavailable. |

## Circuit breaker progression

```mermaid
stateDiagram-v2
  [*] --> ALLOW
  ALLOW --> "SPIKE DETECTED": EWMA / z-score alert
  "SPIKE DETECTED" --> "RISK EVAL"
  "RISK EVAL" --> CRITICAL: risk >= 80 or critical spike
  CRITICAL --> "TEMPORARY BLOCK"
  "TEMPORARY BLOCK" --> MONITOR: cooldown elapsed
  MONITOR --> RECOVERY: no critical recurrence
  RECOVERY --> ALLOW: guarded recovery completed
  "RISK EVAL" --> MONITOR: elevated non-critical risk
```
