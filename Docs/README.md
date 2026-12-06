# AlphaPulse — Engineering Blueprint

**Status:** Architecture baseline for v0.1  
**Product:** Hybrid, open-source multi-market quantitative intelligence terminal  
**Primary principle:** Forecast quality and data integrity outrank feature breadth.

## Locked decisions

- **Deployment:** Hybrid. Cloud market-data ingestion and fan-out; local reproducible model research; cloud inference only for approved model versions.
- **Audience:** Personal trading research and public open-source users.
- **Research:** Parallel model experiments behind a common evaluation protocol.
- **Top operational priority:** Real-time coverage and responsiveness, with explicit freshness/coverage metadata.
- **Initial production scope:** Binance Spot, BTCUSDT / ETHUSDT / SOLUSDT, 5m / 15m / 1h / 4h forecasts.
- **Initial model:** LightGBM classification/regression baselines plus statistical baselines; no deep model enters production without out-of-sample evidence.
- **Execution:** No live order placement in v0.1. Research and paper-trading only.

## Document map

| File | Purpose |
|---|---|
| `01_PRD.md` | Product vision, users, scope, outcomes |
| `02_TRD.md` | Architecture, stack, deployment, reliability |
| `03_SRS.md` | Functional and non-functional requirements |
| `04_DATABASE_SCHEMA.sql` | Initial PostgreSQL schema |
| `05_API_CONTRACTS.md` | REST/WebSocket contracts and examples |
| `06_DATA_INGESTION.md` | Provider adapters, normalization, quality, recovery |
| `07_MODEL_TRAINING_PIPELINE.md` | Features, labels, experiments, inference |
| `08_QUANT_VALIDATION.md` | Leakage prevention, walk-forward testing, metrics, release gates |
| `09_FIRST_14_DAYS.md` | Detailed first two-week execution plan |
| `10_DECISION_LOG.md` | Assumptions, trade-offs, unresolved decisions |

## Non-goals for v0.1

- Guaranteed or exact future-price prediction.
- Automatic live trading or brokerage execution.
- Unrestricted all-market real-time data.
- Paid data redistribution without provider permission.
- LLM-generated price forecasts.
- Options-chain prediction, news sentiment and social sentiment.
- Claims of profitability before independent validation.

## How to use this blueprint

1. Implement the first 14-day tasks in order.
2. Do not build a polished terminal before the data and baseline research pipeline works.
3. Keep provider adapters, normalized data, features, labels, models and forecasts separate.
4. Every forecast must be immutable and attributable to a data snapshot, model version and feature version.
5. Promote models only through the validation gates in `08_QUANT_VALIDATION.md`.

## Important disclaimer

AlphaPulse is research software. Forecasts are uncertain estimates, not guarantees or personalized financial advice. Data availability, redistribution rights and regulatory obligations vary by provider, market and jurisdiction. Review provider terms and obtain appropriate legal advice before public commercial distribution.
