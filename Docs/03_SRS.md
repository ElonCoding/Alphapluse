# 03 — Software Requirements Specification (SRS)

## 1. System context

AlphaPulse comprises ingestion workers, canonical market storage, research pipelines, inference services, a web terminal and a browser extension. The system is read-only with respect to broker accounts in v0.1.

## 2. Functional requirements

### Market data
- **FR-DATA-001:** The system shall ingest historical OHLCV candles for configured instruments.
- **FR-DATA-002:** The system shall ingest live provider events through WebSocket adapters where supported.
- **FR-DATA-003:** Every normalized record shall identify provider, venue, instrument, timeframe, event timestamp and receive timestamp.
- **FR-DATA-004:** The system shall distinguish open/in-progress candles from finalized candles.
- **FR-DATA-005:** The system shall detect duplicate, missing, out-of-order and stale data.
- **FR-DATA-006:** The system shall backfill gaps after reconnect and reconcile stored records.
- **FR-DATA-007:** The system shall expose data coverage and feed status to clients.

### Forecasting
- **FR-ML-001:** The system shall support multiple model families behind a common prediction interface.
- **FR-ML-002:** Each forecast shall identify model version, feature version, data cutoff and forecast horizon.
- **FR-ML-003:** Forecast outputs shall include uncertainty or quantile information.
- **FR-ML-004:** The system shall support `no_signal` or `unavailable` outcomes.
- **FR-ML-005:** Only approved model versions shall be served in production.
- **FR-ML-006:** Forecast records shall be immutable after creation; later corrections shall be represented as separate events.

### Validation
- **FR-VAL-001:** Experiments shall use chronological splits.
- **FR-VAL-002:** The pipeline shall support walk-forward evaluation.
- **FR-VAL-003:** The pipeline shall detect feature/label timestamp leakage.
- **FR-VAL-004:** Metrics shall include probabilistic scoring and relevant baselines.
- **FR-VAL-005:** Strategy simulations shall include fees, spread and slippage assumptions.
- **FR-VAL-006:** Test results shall retain dataset hash, code commit, config and model artifact hash.

### User interface
- **FR-UI-001:** The terminal shall show instrument, venue, price, timestamp and data freshness.
- **FR-UI-002:** The terminal shall display direction probabilities, expected return and quantile ranges when available.
- **FR-UI-003:** The terminal shall show why a forecast is unavailable or suppressed.
- **FR-UI-004:** The user shall be able to inspect historical forecasts and realized outcomes.
- **FR-UI-005:** The extension shall provide compact read-only market/forecast views.
- **FR-UI-006:** The extension shall not request broad host permissions unless a later feature explicitly requires them and documents the reason.

### Administration
- **FR-OPS-001:** Operators shall be able to disable a provider adapter.
- **FR-OPS-002:** Operators shall be able to promote or roll back model versions.
- **FR-OPS-003:** The system shall record provider, ingestion and model health events.

## 3. Non-functional requirements

- **NFR-LAT-001:** Measure ingestion and fan-out p50/p95/p99; initial target p95 under 500 ms from normalized event to client.
- **NFR-REL-001:** No silent data-gap filling.
- **NFR-REL-002:** Provider reconnect shall trigger backfill and reconciliation.
- **NFR-OBS-001:** All services shall emit structured logs with correlation IDs.
- **NFR-SEC-001:** No exchange secrets in browser clients.
- **NFR-SEC-002:** Use least-privilege permissions and secrets management.
- **NFR-PRIV-001:** Do not collect full browsing history.
- **NFR-PORT-001:** Core domain logic shall not depend on a single browser or market provider.
- **NFR-REPRO-001:** Dataset, feature, code and model versions shall be traceable.
- **NFR-ACCESS-001:** UI must expose stale/degraded state in text, not color alone.

## 4. Forecast response semantics

- `ready`: forecast available and input data passes freshness/quality gates.
- `stale`: forecast exists but input data is older than model policy allows.
- `no_signal`: model ran but no actionable edge passed the threshold.
- `unavailable`: required data/model/service missing or invalid.
- `warming_up`: insufficient lookback data for features.

Do not map `no_signal` to bearish or neutral. It is a separate state.

## 5. Acceptance test scenarios

1. A duplicate candle is received: database retains one canonical candle and increments duplicate metric.
2. A stream disconnects: health changes to degraded; reconnect occurs; missing candles are backfilled and reconciled.
3. A candle is not finalized: finalized-candle model does not consume it.
4. A feature uses a future timestamp: validation test fails.
5. Model service is down: API returns `unavailable`, not a cached fabricated prediction.
6. Data is stale: response identifies source timestamp and suppresses forecast if policy requires.
7. A forecast is generated: immutable record includes model, feature, dataset/source metadata and cutoff.
8. Extension is installed: it works without exchange credentials and without broad browsing permissions.
