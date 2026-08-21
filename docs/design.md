# VelocityGuard Design Contract

VelocityGuard is a **real-time fraud intelligence demonstration**. Its decision pipeline is deterministic and model-driven: transaction simulation produces raw events, feature state computes velocity and behavioral indicators, rule and model scores are combined into a bounded **0–100** risk score, and the circuit breaker takes the sole enforcement decision. The explanation layer is intentionally downstream and is restricted to supplied evidence.

| Contract | Implementation decision |
| --- | --- |
| Decisions | `ALLOW`, `MONITOR`, `STEP_UP`, and `BLOCK` are the only outputs. |
| Spike severity | `LOW`, `HIGH`, and `CRITICAL` are the only outputs. |
| Circuit workflow | `ALLOW → SPIKE DETECTED → RISK EVAL → CRITICAL → TEMPORARY BLOCK → MONITOR → RECOVERY`. |
| Graph order | Relationships always traverse `User → IP → Device → Card → Merchant`. |
| Privacy | IP values are pseudonymised for persistence; only synthetic demo data is produced. |
| Model independence | Model unavailable paths retain velocity, behavioral, geo/device, and circuit-breaker protection. |
| Explanation safety | Generated text may never modify the risk score, decision, rule result, severity, or breaker state. |

The live demo uses deterministic synthetic events so attacks can be replayed reliably. A production deployment can replace the local state adapter with Redis and the model adapter with separately versioned ML endpoints without changing the API contracts.
