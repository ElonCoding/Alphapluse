# 02 — Technical Requirements Document (TRD)

## 1. Locked architecture

**Hybrid event-driven architecture**
- Cloud data plane: provider connections, normalization, quality checks, persistence and live fan-out.
- Local research plane: historical downloads, feature generation, model training, backtests and experiment tracking.
- Cloud inference plane: serves only approved model artifacts; can initially run on the same small API deployment.
- Clients: Next.js terminal and WXT-based WebExtensions extension.

Do not place exchange credentials or provider API secrets in the browser extension.

## 2. Logical architecture

```text
Market providers
  | REST backfill / WebSocket streams
  v
Provider adapters
  v
Normalizer + timestamp/sequence checks
  v
Quality gate + event router
  |                     |
  v                     v
PostgreSQL/Timescale    Redis Pub/Sub
  |                     |
  v                     v
Research exports        FastAPI WebSocket gateway
  |                     |
  v                     v
Local research          Web terminal / extension
  |
  v
Feature + label pipeline
  |
  v
Parallel experiments
  |
  v
Validation + model registry
  |
  v
Approved inference artifact
  |
  v
Forecast service -> immutable forecast ledger
```

## 3. Technology baseline

| Layer | Choice | Notes |
|---|---|---|
| Monorepo | pnpm workspaces + Python project tooling | Keep app and research dependencies distinct |
| Extension | WXT + React + TypeScript | Build per browser target; test APIs individually |
| Web terminal | Next.js + TypeScript | Dashboard and research UI |
| API | FastAPI + Pydantic | REST and WebSocket |
| Ingestion | Python asyncio | Provider adapter interface |
| Storage | PostgreSQL + TimescaleDB | Canonical market records and metadata |
| Cache / fan-out | Redis | Ephemeral latest values and pub/sub |
| Research files | Parquet + DuckDB | Cheap local analytical workflow |
| ML | scikit-learn + LightGBM; PyTorch later | Baselines before complex models |
| Experiment tracking | MLflow | Params, code version, metrics, artifacts |
| Model artifact storage | Local filesystem in development; object storage later | Never rely on mutable artifact paths |
| Tests | pytest, Vitest, Playwright | Unit, integration, browser smoke tests |
| Observability | Structured logs + Prometheus-compatible metrics | Add tracing when service count grows |
| Deployment | Docker Compose initially | Avoid Kubernetes before scale requires it |

## 4. Service boundaries

### market-data
Owns provider connections, REST backfill, symbol metadata, normalized events and data-quality state.

### feature-engine
Builds deterministic features from finalized candles and optional quote/trade data. Feature definitions are versioned.

### forecasting
Loads approved model artifacts, creates forecast distributions and records model lineage.

### backtesting
Consumes point-in-time datasets, labels and cost assumptions. It must not import production live state.

### API
Provides authenticated user-facing reads, public market snapshots, forecast queries and WebSocket subscriptions.

### extension
A read-only client. It never calculates a trusted forecast independently and never holds exchange secrets.

## 5. Real-time design

- Use one managed connection per provider/market partition where possible, not one connection per browser user.
- Fan out normalized events to clients via Redis or an equivalent broker.
- Coalesce UI updates; do not forward every raw trade to every client.
- Use finalized candles for candle-based features unless the model is explicitly trained for intrabar updates.
- Maintain a latest-value cache keyed by venue/instrument/stream.
- Attach `event_time`, `received_at`, `source`, `sequence` (if available), and `is_final`.
- Mark a feed stale when heartbeat or event-age thresholds are breached.
- Reconnect with exponential backoff and jitter.
- After reconnect, REST-backfill the gap and reconcile before marking the stream healthy.
- Rotate/reconnect before provider-enforced connection lifetime limits.

## 6. Latency objectives

Initial engineering SLOs to measure, not guarantees:
- Cloud receive-to-normalize p95: under 250 ms for candle events under normal load.
- Normalized-event-to-client-fanout p95: under 500 ms.
- Forecast API p95: under 1,000 ms for CPU LightGBM inference.
- Staleness detection: under 10 seconds for an expected active stream, subject to provider cadence.
- Reconnect + reconciliation: target under 30 seconds where provider availability permits.

Report actual p50/p95/p99 and do not label exchange-to-cloud time as controllable latency.

## 7. Reliability and failure handling

- Provider disconnect: reconnect, backfill missing interval, reconcile.
- Database unavailable: bounded in-memory buffer; stop claiming durable capture; alert and degrade.
- Redis unavailable: API may serve cached snapshots but should flag degraded live delivery.
- Model unavailable: return `forecast_status=unavailable`, never fabricate a signal.
- Stale data: suppress forecasts or mark them explicitly stale according to model policy.
- Clock skew: compare host time with provider/server time; retain source and receive timestamps.
- Schema change: quarantine unknown payloads and alert; do not silently coerce.
- Poison messages: dead-letter/quarantine with redacted payload sample and provider event ID.

## 8. Security

- Secrets only in server environment or secret manager.
- No secrets committed to Git or shipped to extension.
- CORS allowlist; rate limits; request validation.
- WebSocket auth and per-user subscription limits.
- Parameterized SQL; least-privilege database roles.
- Dependency scanning and pinned lockfiles.
- No broker trading permissions in v0.1.
- Avoid collecting browsing history; extension requests only permissions required for its explicit features.
- Audit model promotion and production configuration changes.

## 9. Deployment topology

### Local development
Docker Compose:
- PostgreSQL/TimescaleDB
- Redis
- FastAPI
- ingestion worker
- Next.js app
- MLflow optional profile

Research runs locally with Python virtual environment and Parquet datasets.

### Public beta
- One small cloud API/data worker.
- Managed or single-node PostgreSQL.
- Redis only when multiple workers or fan-out require it.
- Object storage for immutable dataset/model artifacts.
- Separate provider credentials per environment.
- Public users consume shared data only where provider terms permit.

## 10. Scaling triggers

Do not add Kafka, Kubernetes or GPU inference by default. Reassess when:
- one process cannot keep up with event ingestion;
- backpressure causes measurable data loss;
- multiple independent consumers need durable replay;
- provider partitions require independent scaling;
- CPU inference exceeds latency SLO under measured load.

At that point consider NATS or Kafka for durable event distribution, and separate inference workers.
