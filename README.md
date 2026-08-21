# VelocityGuard — Real-Time Fraud-Spike & Velocity Sentinel

VelocityGuard is a security operations demonstration platform for **collective fraud behaviour**, rather than isolated transaction rules. It generates deterministic payment traffic, creates card-testing and flash-sale scenarios, computes multi-layered risk, opens incidents, and activates merchant circuit breakers in a live SOC dashboard.

> **Decisioning is deterministic and model-driven.** The explanation component receives pre-computed evidence and is expressly forbidden from changing the risk score, severity, decision, or circuit-breaker state.

## What is included

| Capability | Implementation |
| --- | --- |
| Traffic simulator | Normal, `card_testing`, and `flash_sale` scenarios with replayable traffic distributions. |
| Stateful features | Per-user, per-IP, per-device and per-merchant windows, behavioral deviation, geo/device changes, and entity-cardinality signals. |
| Rules and spike detection | Configurable velocity controls plus EWMA and rolling z-score merchant spike scoring with exact `LOW`, `HIGH`, and `CRITICAL` severity labels. |
| Model path | A Python service supplies **Isolation Forest** anomaly scores and **XGBoost** fraud probabilities. A time-bounded adapter degrades safely when it is unavailable. |
| Hybrid risk | Bounded 0–100 score with exact `ALLOW`, `MONITOR`, `STEP_UP`, and `BLOCK` outputs. |
| Relationship intelligence | User → IP → Device → Card → Merchant graph and suspicious-cluster score. |
| Response | Merchant circuit-breaker progression: `ALLOW → SPIKE DETECTED → RISK EVAL → CRITICAL → TEMPORARY BLOCK → MONITOR → RECOVERY`. |
| Analyst layer | Evidence-bounded deterministic fallback and an optional structured LLM enrichment action. |
| Observability | Prometheus-compatible `/metrics`, health checks, threat feed, incident dossiers, and audit persistence hooks. |

## Architecture

See [docs/architecture.md](docs/architecture.md) for the architecture and state diagrams, [docs/api.md](docs/api.md) for endpoints, and [docs/design.md](docs/design.md) for non-negotiable decision contracts.

## Quick start

The managed preview runs the React and Node application directly.

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`, then use **Inject card test** and **Inject flash spike**. The dashboard starts with a normal-history baseline so the flash event can demonstrate a critical merchant incident.

For a scripted local replay:

```bash
chmod +x demo.sh
./demo.sh
```

## Optional model and infrastructure services

The repository ships a Docker Compose specification for PostgreSQL, Redis, and the standalone Python model service.

```bash
docker compose up postgres redis model-service
export MODEL_SERVICE_URL=http://localhost:8001
pnpm dev
```

The initial model artifacts are generated with:

```bash
python3 -m pip install -r ml/requirements.txt
python3 ml/training/train_models.py
python3 -m uvicorn ml.model_service:app --host 0.0.0.0 --port 8001
```

The included synthetic trainer is for a reproducible demo only. Production models require governed feature definitions, labelled outcomes, temporal validation, drift monitoring, model versioning, and approval controls.

## API examples

Health and Prometheus metrics:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/metrics
```

`POST /predict` is preserved exactly and requires the full transaction-event contract:

```bash
curl -X POST http://localhost:3000/predict \
  -H 'Content-Type: application/json' \
  -d '{
    "transactionId":"txn_demo_001","timestamp":1735689600000,
    "userId":"usr_demo","merchantId":"mrc_flash","amount":99,
    "currency":"INR","ipAddress":"198.51.100.24","country":"IN",
    "deviceId":"dev_demo","cardToken":"card_demo","paymentMethod":"card",
    "accountAgeDays":8,"isNewDevice":true,"scenario":"card_testing"
  }'
```

The response provides `fraud_probability`, `anomaly_score`, `riskScore`, the enforcement decision, evidence, model source, and circuit-breaker state.

## Testing

```bash
pnpm test
pnpm check
pnpm build
```

Tests cover transaction validation, graph ordering, velocity evidence, EWMA/z-score spike detection, critical circuit-breaker action, and explanation-layer safety.

## Security posture

Only synthetic data is generated. Persistence hashes IP values, transaction input is schema-validated, model-service calls are time-bounded, and both model and LLM failure paths leave deterministic protections in place. The heartbeat callback accepts only authenticated scheduled invocations and returns structured errors for investigation.
