# 06 — Data Ingestion Specification

## 1. Initial provider

**Binance Spot public market data** for the initial research and beta environment.

Public market-data-only REST and WebSocket endpoints are documented by Binance. Confirm current endpoint behavior, request weights, stream limits and terms before deployment.

Potential endpoints:
- REST candles: `GET /api/v3/klines`
- REST exchange metadata: `GET /api/v3/exchangeInfo`
- REST server time: `GET /api/v3/time`
- WebSocket kline stream: `<symbol>@kline_<interval>`
- Public market-data-only REST host: `data-api.binance.vision`
- Public market-data-only WebSocket host: `data-stream.binance.vision`

Do not hardcode provider assumptions in domain logic.

## 2. Adapter interface

Every adapter should implement:

```python
class MarketDataAdapter(Protocol):
    async def list_instruments(self) -> list[Instrument]: ...
    async def fetch_candles(
        self, symbol: str, interval: str,
        start_ms: int, end_ms: int | None
    ) -> list[NormalizedCandle]: ...
    async def stream(self, subscriptions: list[Subscription]) -> AsyncIterator[MarketEvent]: ...
    async def health(self) -> ProviderHealth: ...
```

Provider-specific raw payloads must be converted at the adapter boundary.

## 3. Normalized event contract

Required fields:
- provider
- venue
- symbol
- asset_class
- event_type
- event_time
- received_at
- source_sequence or event ID where available
- timeframe where applicable
- `is_final` for candles
- raw payload hash
- schema version

Do not use local receive time as the market event time.

## 4. Candle normalization

Canonical candle:
- `open_time` UTC
- `close_time` UTC
- OHLC decimal values
- base volume
- quote volume if available
- trade count if available
- `is_final`
- `quality_status`
- source and venue

Validation:
- high >= max(open, close, low)
- low <= min(open, close, high)
- volume >= 0
- open_time aligned to timeframe/session rules
- no duplicate primary key
- close_time > open_time
- source event time not implausibly ahead of receive time
- finalized candle is not silently overwritten by a conflicting final candle

If provider sends a correction, retain an audit record and apply an explicit correction policy.

## 5. Historical backfill

1. Read provider server time.
2. Fetch exchange instrument metadata.
3. Fetch candles in bounded pages respecting provider limits.
4. Normalize and validate each page.
5. Persist idempotently using `(venue, instrument, timeframe, open_time)`.
6. Record source snapshot and download time.
7. Verify continuity against expected candle schedule.
8. Record gaps; retry only bounded transient errors.
9. Export a versioned Parquet dataset and SHA-256 hash.

Use UTC consistently. Session-based markets require exchange calendars and holidays; do not apply crypto's continuous schedule to equities.

## 6. Live stream lifecycle

- Subscribe only to configured symbols and intervals.
- Maintain one or a small number of provider connections per worker.
- Respond to ping/pong as required by provider.
- Reconnect with exponential backoff plus jitter.
- Rotate connections before documented maximum lifetime.
- On reconnect, fetch REST candles from last durable finalized candle through current server time.
- Reconcile overlapping candles before declaring healthy.
- Track reconnect count, message rate, lag and gap count.

## 7. Freshness policy

Freshness is a property of the feed and stream cadence, not a universal fixed number.

For each stream configure:
- expected update interval;
- warning threshold;
- stale threshold;
- maximum forecast input age.

For a finalized 5-minute candle stream, a lack of new finalized candle during the current candle is not automatically stale. Use provider heartbeat and expected event cadence. For trade/ticker streams, thresholds differ.

Forecast service must receive freshness state and enforce model-specific eligibility.

## 8. Gap detection and reconciliation

Expected candle times are generated from the venue calendar and timeframe.
- Missing expected candle -> create `data_gap`.
- Re-fetch bounded time range from REST.
- Compare overlap with stored records.
- Mark resolved only after canonical records are present and validated.
- If provider history cannot resolve the gap, preserve it as unresolved.
- Never fabricate a candle by forward-filling OHLCV.

## 9. Rate limits and backpressure

- Respect documented request weights and WebSocket limits.
- Use token-bucket throttling.
- Bound in-memory queues.
- If queue depth exceeds threshold, shed noncritical UI updates, not durable capture.
- Persist before fan-out when durable capture is required.
- Use separate quotas per provider credential/IP where applicable.
- Expose throttling and dropped-event counters.

## 10. Multi-market expansion gates

Before enabling a new market:
1. Verify provider licensing and redistribution rights.
2. Define instrument master and corporate-action handling if relevant.
3. Define market calendar, holidays, time zones and sessions.
4. Define price precision, lot size, tick size and contract multipliers.
5. Validate historical/live consistency.
6. Document feed coverage (IEX vs SIP, venue-specific vs consolidated).
7. Add provider contract tests and a data-quality report.

## 11. Data entitlement principle

Publicly reachable endpoints do not automatically grant rights to redistribute data or provide it as a commercial service. Keep provider entitlements and permitted use explicit in provider configuration and product documentation.
