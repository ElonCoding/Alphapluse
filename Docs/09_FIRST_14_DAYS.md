# 09 — First 14 Days: Execution Plan

## Definition of done by Day 14

- Monorepo and reproducible local environment.
- Binance Spot historical candle downloader for BTCUSDT.
- Live kline WebSocket collector.
- Canonical candle schema and validation.
- Gap detection and REST reconciliation.
- Versioned Parquet dataset with content hash.
- Baseline feature/label pipeline.
- First baseline evaluation report.
- No UI polish required.

## Day 1 — Repository and environment
- Create monorepo folders and Python package.
- Add `.env.example`; never commit secrets.
- Add Docker Compose for PostgreSQL and Redis (Redis may be optional initially).
- Pin dependencies and runtime versions.
- Add lint/format/test commands.
- Write architecture decision record for provider and timestamp semantics.

**Acceptance:** A new clone can start services and run a smoke test.

## Day 2 — Canonical types and database
- Define Instrument, Candle, ProviderEvent and FeedHealth types.
- Add SQL migrations for providers, venues, instruments, candles, feed_health and data_gaps.
- Use UTC-aware timestamps.
- Add idempotent candle upsert.
- Add unit tests for decimal conversion and timestamp alignment.

**Acceptance:** Insert the same candle twice without duplicate rows.

## Day 3 — Historical REST downloader
- Fetch exchange metadata.
- Fetch BTCUSDT 5m candles for a bounded date range.
- Handle pagination and provider throttling.
- Persist raw response hash and normalized candle rows.
- Add retry/backoff for transient errors.

**Acceptance:** Download can resume and is idempotent.

## Day 4 — Data-quality checks
- Validate OHLC relationships, volume, alignment and duplicates.
- Detect missing expected candles.
- Add quarantine for invalid rows.
- Generate a data-quality report.

**Acceptance:** Tests prove invalid candles are rejected/quarantined and gaps are visible.

## Day 5 — WebSocket collector
- Subscribe to BTCUSDT kline stream.
- Persist event time and receive time separately.
- Distinguish in-progress from finalized candles.
- Add heartbeat, reconnect and exponential backoff.
- Record connection health metrics.

**Acceptance:** Collector survives a forced disconnect without silently losing a gap.

## Day 6 — Backfill and reconciliation
- On reconnect, request REST candles from last durable finalized candle.
- Reconcile overlap with stored records.
- Resolve data gaps only after verification.
- Add test simulating a missing interval.

**Acceptance:** A deliberately removed candle is restored from provider history or remains explicitly unresolved.

## Day 7 — Dataset export
- Export canonical candles to Parquet partitioned by symbol/timeframe/date.
- Write dataset manifest: provider, range, row count, schema version, code commit and SHA-256.
- Load dataset using DuckDB.
- Verify deterministic export.

**Acceptance:** Same source snapshot and code produce same content hash.

## Day 8 — Feature pipeline
- Implement log returns, rolling returns, realized volatility, ATR, RSI, moving-average distances and volume z-score.
- Ensure features are shifted/aligned so they only use information available at prediction time.
- Add feature version and config.
- Add boundary tests.

**Acceptance:** A test asserts no feature timestamp exceeds its prediction cutoff.

## Day 9 — Labels and split manifest
- Define fixed forecast horizons.
- Implement up/down/flat labels with thresholds fixed ex ante or fitted only on training data.
- Store label start/end timestamps.
- Create chronological walk-forward split manifest.
- Purge overlapping label windows.

**Acceptance:** Split tests prove no prohibited overlap or future leakage.

## Day 10 — Baselines
- Implement zero-return/base-rate baseline.
- Implement simple momentum baseline.
- Implement logistic regression baseline.
- Evaluate Brier score, log loss, balanced accuracy and confusion matrix.

**Acceptance:** Baseline report generated from frozen dataset and split manifest.

## Day 11 — First LightGBM experiment
- Train LightGBM classifier on the same features/splits.
- Tune only within training/validation folds.
- Log parameters, code commit, dataset hash and metrics.
- Compare to baselines.

**Acceptance:** Reproducible experiment artifact and comparison table.

## Day 12 — Quantile/volatility experiments
- Train q10/q50/q90 return regressors or quantile models.
- Add EWMA volatility baseline; evaluate GARCH only if data and time permit.
- Evaluate pinball loss, interval coverage and volatility loss.
- Do not promote based on one test window.

**Acceptance:** Forecast distribution evaluation report.

## Day 13 — Validation hardening
- Add leakage tests and deliberately broken feature test.
- Add bootstrap confidence intervals where appropriate.
- Evaluate by timeframe and asset (BTC only at this point).
- Add transaction-cost sensitivity to any simulated strategy.
- Record abstention rate.

**Acceptance:** Validation report explicitly states where candidate fails or lacks evidence.

## Day 14 — Research review and decision
- Freeze v0 dataset and experiment configs.
- Review baseline vs LightGBM.
- Decide whether ML candidate advances to paper forecasts.
- Create issues for ETH/SOL, API service, forecast ledger and UI.
- Publish internal model card draft.

**Acceptance:** Written go/no-go decision. If ML does not beat baseline, keep the baseline and investigate rather than forcing a release.

## Daily operating discipline
- Commit small changes.
- Keep raw provider payloads or hashes for debugging, subject to storage/terms.
- Never overwrite experiment results.
- Track data lag and gap count daily.
- No feature or model change without updating its version.
