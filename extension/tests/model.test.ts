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
});
