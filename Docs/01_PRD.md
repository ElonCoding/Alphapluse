# 01 — Product Requirements Document (PRD)

## 1. Product summary

**AlphaPulse** is a quantitative market-intelligence platform that ingests market data, estimates future return and volatility distributions, detects market regimes, and records forecasts so that users can evaluate model performance over time.

The product consists of:
- A web terminal for detailed research and monitoring.
- A cross-browser extension for compact market context, watchlists and alerts.
- A cloud data plane for provider ingestion, normalization and live distribution.
- Local research tooling for repeatable model experiments.
- A controlled inference service for approved model versions.

## 2. Problem statement

Retail traders commonly encounter disconnected indicators, opaque signal services and retrospective chart explanations. Many products display a direction or target without disclosing:
- what data was available at forecast time;
- which model and feature version generated the forecast;
- how probability estimates were calibrated;
- how the forecast performed on unseen data;
- whether fees, spread, slippage and market coverage were considered.

AlphaPulse addresses this by making forecast generation, uncertainty and evaluation first-class product capabilities.

## 3. Product principles

1. **Evidence over certainty:** probabilities and ranges, never guarantees.
2. **No forecast is also an output:** abstention is preferable to low-quality signals.
3. **Reproducibility:** every forecast can be reconstructed from versioned inputs and code.
4. **Coverage transparency:** show provider, venue, feed type, delay and last update.
5. **Research before polish:** prove a baseline before expanding UI or markets.
6. **Provider-neutral core:** market-specific behavior belongs in adapters.
7. **Privacy by default:** do not collect broker credentials or browsing history.

## 4. Users and jobs-to-be-done

### Personal trader
- Wants a compact, current view of instrument state and forecast uncertainty.
- Needs clear freshness and feed-quality indicators.
- Wants to review past forecasts rather than rely on memory.

### Quantitative researcher / developer
- Wants reproducible datasets, labels, experiments and backtests.
- Needs model comparisons under the same splits and costs.
- Wants local training without requiring a paid GPU.

### Open-source contributor
- Wants documented provider interfaces, deterministic tests and accessible starter tasks.
- Needs a development environment that works without private credentials.

## 5. Target markets and rollout

### Architecture target
Crypto, equities, indices, FX and commodities.

### Release sequence
- **v0.1:** Binance Spot; BTCUSDT, ETHUSDT, SOLUSDT; 5m, 15m, 1h, 4h.
- **v0.2:** Additional crypto venues and instruments after normalization and venue-disagreement analysis.
- **v0.3:** US equities via an explicitly labeled feed such as Alpaca IEX where permitted; no claim of consolidated coverage on IEX-only data.
- **Later:** Indian equities/derivatives, FX and commodities only after verifying licensed data access, session calendars, symbol metadata and redistribution rights.

“All markets” is a long-term architecture goal, not a v0.1 coverage promise.

## 6. Core user journeys

### Journey A — Inspect a forecast
1. User selects instrument, venue and horizon.
2. UI shows last price, candle timestamp, feed source and freshness.
3. Forecast card displays direction probabilities, expected return, quantile range, volatility estimate and abstention reason if applicable.
4. User opens explanation showing model version, feature groups and recent validation performance.
5. Forecast is retained in immutable history.

### Journey B — Evaluate historical performance
1. User selects market, symbol, horizon, model and date range.
2. System shows sample count, coverage, calibration, directional metrics and cost-adjusted strategy metrics where applicable.
3. UI distinguishes research backtest, paper-trading and live outcomes.
4. Results include confidence intervals and baseline comparisons.

### Journey C — Research locally
1. Developer clones repository and starts local services.
2. Public data downloader obtains permitted historical data.
3. Dataset builder validates and versions data.
4. Multiple model experiments run using the same split manifest.
5. Metrics and artifacts are tracked; only approved candidates can be deployed.

## 7. v0.1 scope

### Must have
- Binance Spot REST historical candle ingestion.
- Binance public WebSocket market stream ingestion.
- Canonical instrument and candle schema.
- UTC timestamps and explicit final-candle flag.
- Gap, duplicate, stale and outlier detection.
- Local dataset export to Parquet.
- Baseline models: no-change / historical drift / logistic or linear baseline as appropriate.
- LightGBM directional model and return/quantile experiment.
- Walk-forward validation and leakage checks.
- Immutable forecast records.
- Minimal REST API and WebSocket fan-out.
- Minimal web status/research screen.
- Paper-only evaluation.

### Should have
- Redis cache/pub-sub.
- TimescaleDB hypertables.
- Model experiment tracking.
- Forecast calibration and reliability plots.
- Extension skeleton and read-only forecast popup.

### Not in v0.1
- Live brokerage execution.
- User API-key storage.
- Copy trading.
- Options strategy recommendations.
- LLM-based prediction.
- All-market real-time coverage.
- Claims of profitability.

## 8. Success metrics

### Data operations
- Candle completeness by instrument/timeframe.
- Event-to-ingestion latency p50/p95/p99.
- Stale-feed duration and reconnect recovery time.
- Duplicate and out-of-order event rate.
- Provider uptime and subscription coverage.

### Forecast research
- Brier score and log loss against base-rate baselines.
- Calibration by probability bucket.
- MAE/RMSE for return or price estimates.
- Pinball loss and interval coverage for quantiles.
- Directional precision/recall with confidence intervals.
- Net strategy metrics after realistic costs, only if a strategy is evaluated.

### Product
- Forecast history review usage.
- Watchlist retention.
- Alert usefulness feedback.
- Contributor setup success.
- Number of reproducible experiments.

No arbitrary accuracy target is a release criterion. A model must beat a relevant baseline out-of-sample and remain calibrated.

## 9. Risks

| Risk | Mitigation |
|---|---|
| False confidence in forecasts | Calibration, uncertainty, abstention, public history |
| Data outages or gaps | Heartbeats, REST backfill, stale flags |
| Provider terms prohibit redistribution | Provider-specific entitlements and no unauthorized relay |
| Overfitting | Walk-forward, purging, holdout, multiple-testing controls |
| Cross-market schema mismatch | Canonical schema plus asset-specific extensions |
| Low-latency expectations exceed free feeds | Publish measured latency and feed limitations |
| Model drift | Monitoring, rollback and retraining review |
| Regulatory exposure | No execution in v0.1; jurisdiction-specific legal review |

## 10. Acceptance criteria for v0.1

- A clean clone can ingest and validate BTCUSDT candles.
- Re-running a dataset build with the same source snapshot and code produces the same dataset hash.
- A baseline and at least one ML candidate are evaluated using identical chronological splits.
- Validation detects deliberately injected leakage in tests.
- Forecast API returns model version, source timestamp, freshness and uncertainty.
- No forecast is emitted when required data is stale or invalid.
- All predictions are stored with immutable IDs and timestamps.
- No live trading or withdrawal-capable credentials are required.
