# VelocityGuard API Contract

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/predict` | `POST` | Computes fraud probability, anomaly signals, risk assessment, and a decision for one transaction event. |
| `/api/trpc/fraud.snapshot` | tRPC query | Returns dashboard metrics, chart series, incidents, threat feed, graph, and breaker states. |
| `/api/trpc/fraud.runScenario` | tRPC mutation | Runs a bounded batch of `normal`, `card_testing`, or `flash_sale` simulation events. |
| `/api/trpc/fraud.resetDemo` | tRPC mutation | Restores a deterministic demonstration state. |
| `/metrics` | `GET` | Emits Prometheus-compatible counter and gauge text. |
| `/api/scheduled/simulate` | `POST` | Heartbeat-compatible, authenticated simulation handler for deployed periodic demonstrations. |

`POST /predict` accepts the shared `TransactionEvent` contract. It returns an object containing `fraud_probability`, a `riskScore` in the range **0–100**, a decision label, triggered signals, and the circuit breaker state. The explanation text is included only as derived analyst context and cannot affect detection or enforcement.

