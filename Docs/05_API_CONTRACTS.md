# 05 — API Contracts

Base path: `/api/v1`  
Transport: HTTPS REST; WebSocket for live updates.  
All timestamps: RFC 3339 UTC.  
All prices/quantities: decimal strings at the API boundary to avoid floating-point serialization ambiguity.

## 1. Common response envelope

```json
{
  "request_id": "req_01J...",
  "data": {},
  "meta": {
    "generated_at": "2026-12-05T00:00:00Z",
    "api_version": "1"
  }
}
```

Errors:

```json
{
  "request_id": "req_01J...",
  "error": {
    "code": "DATA_STALE",
    "message": "Required market data is stale.",
    "retryable": true
  }
}
```

## 2. GET `/health`

Returns service health, not provider health.

```json
{
  "status": "ok",
  "services": {
    "database": "ok",
    "redis": "ok",
    "inference": "ok"
  }
}
```

## 3. GET `/market/instruments`

Query:
- `asset_class` optional
- `venue` optional
- `active` optional

Returns instrument ID, canonical symbol, venue, asset class, instrument type and metadata.

## 4. GET `/market/candles`

Query:
- `symbol` required
- `venue` required
- `timeframe` required
- `start` and `end` required
- `limit` optional, bounded by server

Response:

```json
{
  "data": {
    "symbol": "BTCUSDT",
    "venue": "BINANCE_SPOT",
    "timeframe": "5m",
    "candles": [
      {
        "open_time": "2026-12-05T00:00:00Z",
        "close_time": "2026-12-05T00:04:59.999Z",
        "open": "90000.10",
        "high": "90120.00",
        "low": "89980.00",
        "close": "90080.50",
        "volume": "123.45",
        "is_final": true,
        "quality_status": "valid"
      }
    ],
    "coverage": {
      "source": "binance_spot",
      "last_event_at": "2026-12-05T00:05:00Z",
      "freshness_ms": 180,
      "status": "healthy"
    }
  }
}
```

## 5. GET `/market/health`

Query: `symbol`, `venue`, optional `timeframe`.

Returns:
- `status`: healthy/degraded/stale/disconnected/disabled
- `last_event_at`
- `last_received_at`
- `freshness_ms`
- `known_gaps`
- `coverage_description`
- `provider_notice`

## 6. GET `/forecasts/latest`

Query:
- `symbol`
- `venue`
- `timeframe`
- `horizon_seconds`

Response:

```json
{
  "data": {
    "forecast_id": "f0e1...",
    "status": "ready",
    "symbol": "BTCUSDT",
    "venue": "BINANCE_SPOT",
    "timeframe": "5m",
    "horizon_seconds": 1800,
    "created_at": "2026-12-05T00:05:02Z",
    "input_cutoff_at": "2026-12-05T00:05:00Z",
    "model": {
      "name": "lgbm_direction_v1",
      "version": "1.0.0"
    },
    "probabilities": {
      "up": 0.61,
      "down": 0.29,
      "flat": 0.10
    },
    "expected_return": 0.0012,
    "return_quantiles": {
      "q10": -0.0017,
      "q50": 0.0010,
      "q90": 0.0045
    },
    "volatility_estimate": 0.0021,
    "data_quality": {
      "status": "healthy",
      "freshness_ms": 180
    },
    "explanation": {
      "regime": "high_volatility_trend",
      "contributing_feature_groups": ["momentum", "realized_volatility", "volume"]
    }
  }
}
```

For `no_signal`, probability fields may be present but `signal` must be absent. For `unavailable` or `warming_up`, explain the reason.

## 7. GET `/forecasts/history`

Query:
- `symbol`, `venue`, `timeframe`
- `horizon_seconds`
- `from`, `to`
- pagination cursor

Returns immutable forecast records and outcomes when matured.

## 8. GET `/models`

Returns model name, version, asset/timeframe eligibility, status, validation window, dataset hash and approved metrics.

Do not expose internal secrets, private artifact paths or user-specific credentials.

## 9. WebSocket `/api/v1/stream`

Client subscription:

```json
{
  "action": "subscribe",
  "channels": [
    "market:BINANCE_SPOT:BTCUSDT:5m",
    "forecast:BINANCE_SPOT:BTCUSDT:5m:1800"
  ]
}
```

Server event:

```json
{
  "type": "market.candle",
  "event_id": "evt_...",
  "event_time": "2026-12-05T00:05:00Z",
  "received_at": "2026-12-05T00:05:00.180Z",
  "is_final": true,
  "data": {}
}
```

Forecast event:

```json
{
  "type": "forecast.updated",
  "event_id": "evt_...",
  "data": {
    "forecast_id": "f0e1...",
    "status": "ready",
    "symbol": "BTCUSDT",
    "horizon_seconds": 1800,
    "model_version": "1.0.0"
  }
}
```

## 10. API behavior requirements

- Validate all symbols against configured instruments.
- Enforce maximum date ranges and result limits.
- Rate-limit public endpoints.
- Support cursor pagination for history.
- Use server-generated request IDs.
- Never return a forecast without model and data lineage.
- Expose stale/degraded states explicitly.
- WebSocket clients must heartbeat and resubscribe after reconnect.
- No endpoint submits orders in v0.1.
