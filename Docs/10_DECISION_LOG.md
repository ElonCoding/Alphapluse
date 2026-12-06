# 10 — Architecture Decision Log

## ADR-001: Hybrid deployment
**Decision:** Cloud data ingestion/fan-out; local research and training; cloud inference for approved artifacts.

**Reason:** Centralized live collection avoids one provider connection per user, while local research lowers infrastructure cost and supports reproducibility.

**Trade-off:** Cloud users depend on service availability; local model research requires users to manage their own compute and data entitlements.

## ADR-002: Crypto-first implementation
**Decision:** Start with Binance Spot BTCUSDT, then ETHUSDT and SOLUSDT.

**Reason:** Public market-data endpoints and continuous market hours make a useful first end-to-end test.

**Trade-off:** Results do not generalize to equities, FX, indices or commodities.

## ADR-003: LightGBM before deep learning
**Decision:** Establish statistical and linear baselines, then LightGBM; deep sequence models later.

**Reason:** Faster iteration, easier debugging and strong tabular baseline.

**Trade-off:** May not capture every temporal dependency; evaluate advanced models only after evidence warrants complexity.

## ADR-004: Forecast distributions, not exact price promises
**Decision:** Return probabilities, expected return, quantiles, volatility and barrier outcomes.

**Reason:** Markets are uncertain; a single precise target conceals uncertainty and is difficult to evaluate honestly.

## ADR-005: Finalized candles for v0.1
**Decision:** Use finalized candles for initial model features.

**Reason:** Avoid intrabar revisions and train/serve mismatch.

**Trade-off:** Slower signal cadence; intrabar models require separately recorded event data and matching historical replay.

## ADR-006: No execution in v0.1
**Decision:** Read-only and paper-trading only.

**Reason:** Reduces security, operational and regulatory risk while the forecast engine is unproven.

## ADR-007: Coverage metadata is mandatory
**Decision:** Every quote/candle/forecast carries venue, provider, feed, timestamps and quality state.

**Reason:** A forecast based on partial or stale coverage must not appear equivalent to one based on consolidated, current data.

## ADR-008: Zero-cost, no-paid-API browser extension mode
**Decision:** The browser extension operates 100% free of cost without requiring paid APIs, user API keys, or mandatory cloud hosting.

**Reason:** Paid market-data or LLM APIs create recurring cost and onboarding friction for open-source users. Unauthenticated public market endpoints (e.g., Binance Spot public REST) combined with on-page TradingView DOM observation and client-side inference allow zero-cost operation.

**Trade-off:** Public unauthenticated endpoints cover major crypto pairs cleanly; non-crypto symbols without a free public feed fall back to DOM-observed price series and clearly display degraded/limited coverage metadata.

## ADR-009: TradingView chart auto-detection & floating HUD overlay
**Decision:** Automatically detect the active chart (symbol, exchange, timeframe, last price) on TradingView and render a non-intrusive floating overlay on the chart screen.

**Reason:** Users want immediate directional context (`UP`, `DOWN`, or `NEUTRAL / ABSTAIN`) for the exact chart they are viewing without manual symbol entry.

## Open decisions
- Public hosting provider and region.
- Exact TimescaleDB deployment/retention approach.
- Whether to use Redis Streams, Pub/Sub or NATS after measured load.
- Public user authentication strategy.
- Provider licensing and redistribution terms for each future market.
- Forecast horizon/label thresholds after exploratory analysis.
- Model-specific stale thresholds.
- Legal review for public distribution and any future paid features.
