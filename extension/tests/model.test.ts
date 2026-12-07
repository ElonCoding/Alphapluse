import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyRegime, predictDirection } from "../src/engine/model.ts";
import type { FeatureVector } from "../src/types/market.ts";

const BULL_FEATURES: FeatureVector = {
  logReturn1: 0.012,
  logReturn3: 0.028,
  logReturn6: 0.045,
  emaFastSlowSpread: 0.015,
  rsi14: 72,
  macdHistogram: 0.008,
  atrNormalized: 0.01,
  bollingerZ: 1.5,
  realizedVol12: 0.009,
  volumeZ20: 1.2
};

const BEAR_FEATURES: FeatureVector = {
  logReturn1: -0.012,
  logReturn3: -0.028,
  logReturn6: -0.045,
  emaFastSlowSpread: -0.015,
  rsi14: 28,
  macdHistogram: -0.008,
  atrNormalized: 0.01,
  bollingerZ: -1.5,
  realizedVol12: 0.009,
  volumeZ20: 1.2
};

describe("predictDirection", () => {
  it("suppresses forecast and abstains when data is stale or insufficient", () => {
    const stale = predictDirection({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "5m",
      features: BULL_FEATURES,
      candleCount: 100,
      lastCandleTime: 1000,
      freshnessMs: 999_999,
      dataSource: "binance_public",
      dataQuality: "stale"
    });
    assert.equal(stale.abstained, true);
    assert.equal(stale.signal, "NEUTRAL");
    assert.equal(stale.confidence, 0);

    const insuff = predictDirection({
      symbol: "AAPL",
      exchange: "NASDAQ",
      interval: "5m",
      features: null,
      candleCount: 5,
      lastCandleTime: null,
      freshnessMs: 0,
      dataSource: "dom_fallback",
      dataQuality: "insufficient"
    });
    assert.equal(insuff.abstained, true);
    assert.equal(insuff.signal, "NEUTRAL");
    assert.match(insuff.abstainReason ?? "", /5\/30 bars/);
  });

  it("predicts UP on strong bullish features and DOWN on strong bearish features", () => {
    const up = predictDirection({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "5m",
      features: BULL_FEATURES,
      candleCount: 100,
      lastCandleTime: 1_700_000_000_000,
      freshnessMs: 120,
      dataSource: "binance_public",
      dataQuality: "healthy"
    });
    assert.equal(up.signal, "UP");
    assert.equal(up.abstained, false);
    assert.ok(up.probabilities.up > up.probabilities.down);
    assert.equal(up.contributions.length, 3);

    const down = predictDirection({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "5m",
      features: BEAR_FEATURES,
      candleCount: 100,
      lastCandleTime: 1_700_000_000_000,
      freshnessMs: 120,
      dataSource: "binance_public",
      dataQuality: "healthy"
    });
    assert.equal(down.signal, "DOWN");
    assert.equal(down.abstained, false);
    assert.ok(down.probabilities.down > down.probabilities.up);
  });

  it("abstains when probabilities are below threshold", () => {
    const flatFeatures: FeatureVector = {
      logReturn1: 0,
      logReturn3: 0,
      logReturn6: 0,
      emaFastSlowSpread: 0,
      rsi14: 50,
      macdHistogram: 0,
      atrNormalized: 0.005,
      bollingerZ: 0,
      realizedVol12: 0.004,
      volumeZ20: 0
    };
    const res = predictDirection({
      symbol: "ETHUSDT",
      exchange: "BINANCE",
      interval: "15m",
      features: flatFeatures,
      candleCount: 100,
      lastCandleTime: 1_700_000_000_000,
      freshnessMs: 100,
      dataSource: "binance_public",
      dataQuality: "healthy",
      abstainThreshold: 0.55
    });
    assert.equal(res.abstained, true);
    assert.equal(res.signal, "NEUTRAL");
    assert.equal(classifyRegime(flatFeatures), "low_vol_range");
  });

  it("populates features, modelBreakdown, and finalized-only priceContext", () => {
    const candles = Array.from({ length: 40 }, (_, i) => ({
      openTime: i * 60_000,
      closeTime: (i + 1) * 60_000 - 1,
      open: 100 + i,
      high: 101 + i,
      low: 99 + i,
      close: 100.5 + i,
      volume: 500,
      isFinal: true
    }));
    // Append a non-finalized spike candle that must be excluded from priceContext
    candles.push({
      openTime: 40 * 60_000,
      closeTime: 41 * 60_000 - 1,
      open: 140,
      high: 999,
      low: 10,
      close: 500,
      volume: 1000,
      isFinal: false
    });

    const res = predictDirection({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "1m",
      features: BULL_FEATURES,
      candles,
      candleCount: candles.length,
      lastCandleTime: candles[39]!.closeTime,
      freshnessMs: 50,
      dataSource: "binance_public",
      dataQuality: "healthy"
    });

    assert.ok(res.features);
    assert.equal(res.features.rsi14, BULL_FEATURES.rsi14);
    assert.ok(res.modelBreakdown?.linear);
    assert.ok(res.priceContext);
    assert.equal(res.priceContext.currentClose, 139.5);
    assert.ok(res.priceContext.high20 < 200);
    assert.ok(res.priceContext.low20 > 50);
    assert.equal(res.priceContext.recentCloses.length, 24);
  });
});
