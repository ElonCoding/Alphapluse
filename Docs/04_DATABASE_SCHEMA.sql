-- AlphaPulse v0.1 PostgreSQL schema.
-- TimescaleDB is optional for local MVP; enable extension where available.
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS providers (
    id BIGSERIAL PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    terms_url TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS venues (
    id BIGSERIAL PRIMARY KEY,
    provider_id BIGINT NOT NULL REFERENCES providers(id),
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    asset_class TEXT NOT NULL,
    region TEXT,
    UNIQUE(provider_id, code)
);

CREATE TABLE IF NOT EXISTS instruments (
    id BIGSERIAL PRIMARY KEY,
    venue_id BIGINT NOT NULL REFERENCES venues(id),
    symbol TEXT NOT NULL,
    base_asset TEXT,
    quote_asset TEXT,
    asset_class TEXT NOT NULL,
    instrument_type TEXT NOT NULL,
    tick_size NUMERIC,
    lot_size NUMERIC,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE(venue_id, symbol)
);

CREATE TABLE IF NOT EXISTS feed_health (
    id BIGSERIAL PRIMARY KEY,
    provider_id BIGINT NOT NULL REFERENCES providers(id),
    venue_id BIGINT REFERENCES venues(id),
    stream_key TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('healthy','degraded','stale','disconnected','disabled')),
    last_event_at TIMESTAMPTZ,
    last_received_at TIMESTAMPTZ,
    reconnect_count BIGINT NOT NULL DEFAULT 0,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(provider_id, stream_key)
);

CREATE TABLE IF NOT EXISTS candles (
    venue_id BIGINT NOT NULL REFERENCES venues(id),
    instrument_id BIGINT NOT NULL REFERENCES instruments(id),
    timeframe TEXT NOT NULL,
    open_time TIMESTAMPTZ NOT NULL,
    close_time TIMESTAMPTZ NOT NULL,
    open NUMERIC NOT NULL,
    high NUMERIC NOT NULL,
    low NUMERIC NOT NULL,
    close NUMERIC NOT NULL,
    volume NUMERIC NOT NULL,
    quote_volume NUMERIC,
    trade_count BIGINT,
    is_final BOOLEAN NOT NULL,
    source_event_time TIMESTAMPTZ,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    quality_status TEXT NOT NULL DEFAULT 'valid'
      CHECK (quality_status IN ('valid','suspect','invalid','missing_reconciled')),
    raw_event_hash TEXT,
    PRIMARY KEY (venue_id, instrument_id, timeframe, open_time),
    CHECK (high >= low),
    CHECK (volume >= 0)
);
SELECT create_hypertable('candles', 'open_time', if_not_exists => TRUE, migrate_data => TRUE);

CREATE INDEX IF NOT EXISTS idx_candles_instrument_tf_time
ON candles(instrument_id, timeframe, open_time DESC);

CREATE TABLE IF NOT EXISTS data_gaps (
    id BIGSERIAL PRIMARY KEY,
    venue_id BIGINT NOT NULL REFERENCES venues(id),
    instrument_id BIGINT NOT NULL REFERENCES instruments(id),
    timeframe TEXT NOT NULL,
    gap_start TIMESTAMPTZ NOT NULL,
    gap_end TIMESTAMPTZ NOT NULL,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ,
    resolution TEXT,
    CHECK (gap_end > gap_start)
);

CREATE TABLE IF NOT EXISTS datasets (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    source_snapshot JSONB NOT NULL,
    schema_version TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    storage_uri TEXT NOT NULL,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    row_count BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feature_sets (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    code_commit TEXT NOT NULL,
    config JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(name, version)
);

CREATE TABLE IF NOT EXISTS model_versions (
    id UUID PRIMARY KEY,
    model_name TEXT NOT NULL,
    version TEXT NOT NULL,
    model_family TEXT NOT NULL,
    artifact_uri TEXT NOT NULL,
    artifact_hash TEXT NOT NULL,
    feature_set_id UUID NOT NULL REFERENCES feature_sets(id),
    training_dataset_id UUID NOT NULL REFERENCES datasets(id),
    metrics JSONB NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('candidate','approved','staging','production','rejected','retired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(model_name, version)
);

CREATE TABLE IF NOT EXISTS forecasts (
    id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    venue_id BIGINT NOT NULL REFERENCES venues(id),
    instrument_id BIGINT NOT NULL REFERENCES instruments(id),
    timeframe TEXT NOT NULL,
    horizon_seconds INTEGER NOT NULL CHECK (horizon_seconds > 0),
    model_version_id UUID NOT NULL REFERENCES model_versions(id),
    feature_set_id UUID NOT NULL REFERENCES feature_sets(id),
    input_cutoff_at TIMESTAMPTZ NOT NULL,
    source_event_at TIMESTAMPTZ,
    status TEXT NOT NULL CHECK (status IN ('ready','stale','no_signal','unavailable','warming_up')),
    p_up DOUBLE PRECISION,
    p_down DOUBLE PRECISION,
    p_flat DOUBLE PRECISION,
    expected_return DOUBLE PRECISION,
    q10_return DOUBLE PRECISION,
    q50_return DOUBLE PRECISION,
    q90_return DOUBLE PRECISION,
    volatility_estimate DOUBLE PRECISION,
    explanation JSONB NOT NULL DEFAULT '{}'::jsonb,
    input_snapshot_hash TEXT NOT NULL,
    supersedes_id UUID,
    PRIMARY KEY (id, created_at),
    CHECK (
      (p_up IS NULL AND p_down IS NULL AND p_flat IS NULL)
      OR
      (p_up >= 0 AND p_down >= 0 AND p_flat >= 0
       AND abs((p_up + p_down + p_flat) - 1.0) < 0.001)
    )
);
SELECT create_hypertable('forecasts', 'created_at', if_not_exists => TRUE, migrate_data => TRUE);

CREATE INDEX IF NOT EXISTS idx_forecasts_lookup
ON forecasts(instrument_id, timeframe, horizon_seconds, created_at DESC);

CREATE TABLE IF NOT EXISTS forecast_outcomes (
    forecast_id UUID NOT NULL,
    forecast_created_at TIMESTAMPTZ NOT NULL,
    evaluated_at TIMESTAMPTZ NOT NULL,
    realized_return DOUBLE PRECISION,
    realized_direction TEXT CHECK (realized_direction IN ('up','down','flat')),
    realized_volatility DOUBLE PRECISION,
    upper_barrier_hit BOOLEAN,
    lower_barrier_hit BOOLEAN,
    first_barrier TEXT CHECK (first_barrier IN ('upper','lower','neither','ambiguous')),
    evaluation_status TEXT NOT NULL,
    PRIMARY KEY (forecast_id, forecast_created_at),
    FOREIGN KEY (forecast_id, forecast_created_at)
      REFERENCES forecasts(id, created_at)
);

CREATE TABLE IF NOT EXISTS experiments (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    code_commit TEXT NOT NULL,
    config JSONB NOT NULL,
    dataset_id UUID NOT NULL REFERENCES datasets(id),
    feature_set_id UUID NOT NULL REFERENCES feature_sets(id),
    split_manifest JSONB NOT NULL,
    metrics JSONB,
    artifact_uri TEXT,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Notes:
-- 1. Production schema should add retention/compression policies only after workload testing.
-- 2. Forecast immutability should be enforced with database permissions or an update/delete trigger.
-- 3. For high-volume trades/order-book data, use separate tables or object storage; do not overload candles.
-- 4. Numeric precision and partitioning must be revisited per asset class and provider.
