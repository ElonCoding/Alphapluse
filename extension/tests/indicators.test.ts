import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  atr,
  emaSeries,
  macdHistogram,
  realizedVolatility,
  rsi,
  safeLogReturn,
  sma,
  stdDev,
  volumeZScore
} from "../src/engine/indicators.ts";
import type { Candle } from "../src/types/market.ts";

describe("indicators", () => {
  it("computes safeLogReturn and guards invalid prices", () => {
    assert.ok(Math.abs(safeLogReturn(110, 100) - Math.log(1.1)) < 1e-12);
    assert.equal(safeLogReturn(0, 100), 0);
    assert.equal(safeLogReturn(100, -5), 0);
    assert.equal(safeLogReturn(Number.NaN, 100), 0);
  });

  it("computes sma and stdDev", () => {
    assert.equal(sma([1, 2, 3, 4, 5], 3), 4);
    assert.equal(sma([1, 2], 3), null);
    assert.equal(stdDev([10, 10, 10], 3), 0);
  });

  it("computes emaSeries length and monotonic trend", () => {
    const out = emaSeries([10, 11, 12, 13, 14], 3);
    assert.equal(out.length, 5);
    assert.ok(out[4]! > out[0]!);
  });

  it("computes RSI bounds for all-up and all-down series", () => {
    const up = Array.from({ length: 20 }, (_, i) => 100 + i);
    const down = Array.from({ length: 20 }, (_, i) => 200 - i);
    const flat = Array.from({ length: 20 }, () => 100);

    assert.equal(rsi(up, 14), 100);
    assert.equal(rsi(down, 14), 0);
    assert.equal(rsi(flat, 14), 50);
    assert.equal(rsi([100, 101], 14), null);
  });

  it("computes MACD, ATR, realizedVolatility, and volumeZScore", () => {
    const closes = Array.from({ length: 35 }, (_, i) => 100 + i * 0.5);
    const macd = macdHistogram(closes);
    assert.ok(macd !== null && Number.isFinite(macd));

    const candles: Candle[] = closes.map((c, idx) => ({
      openTime: idx * 60_000,
      closeTime: (idx + 1) * 60_000 - 1,
      open: c - 0.2,
      high: c + 0.5,
      low: c - 0.5,
      close: c,
      volume: 100 + (idx === 34 ? 50 : 0),
      isFinal: true
    }));

    const atrVal = atr(candles, 14);
    assert.ok(atrVal !== null && atrVal > 0.9);

    const rvol = realizedVolatility(closes, 12);
    assert.ok(rvol !== null && rvol >= 0);

    const vz = volumeZScore(candles.map((c) => c.volume), 20);
    assert.ok(vz > 2);
  });
});
