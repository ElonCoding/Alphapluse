import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractFeatures } from "../src/engine/features.ts";
import { predictKnnEuclidean } from "../src/engine/knn.ts";
import { predictDirection } from "../src/engine/model.ts";
import type { Candle } from "../src/types/market.ts";

function makeCandles(count: number, direction: 1 | -1): Candle[] {
  const out: Candle[] = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    const step = direction * 0.4 + Math.sin(i * 0.5) * 0.1;
    const open = price;
    const close = Math.max(1, price + step);
    const high = Math.max(open, close) + 0.3;
    const low = Math.min(open, close) - 0.3;
    out.push({
      openTime: i * 300_000,
      closeTime: (i + 1) * 300_000 - 1,
      open,
      high,
      low,
      close,
      volume: 100 + (i % 7) * 10,
      isFinal: true
    });
    price = close;
  }
  return out;
}

describe("predictKnnEuclidean", () => {
  it("returns null when finalized candles are below minimum", () => {
    const candles = makeCandles(25, 1);
    const dummyFeatures = extractFeatures(makeCandles(35, 1))!;
    assert.equal(predictKnnEuclidean(candles, dummyFeatures), null);
  });

  it("ignores non-finalized intrabar candles", () => {
    const candles = makeCandles(45, 1);
    const last = candles[candles.length - 1]!;
    candles[candles.length - 1] = { ...last, close: last.close * 0.5, isFinal: false };
    const features = extractFeatures(candles)!;
    const res = predictKnnEuclidean(candles, features);
    assert.ok(res !== null);
    assert.ok(res.pUp > res.pDown);
  });

  it("predicts UP on persistent uptrend and DOWN on persistent downtrend", () => {
    const upCandles = makeCandles(60, 1);
    const upFeatures = extractFeatures(upCandles)!;
    const upKnn = predictKnnEuclidean(upCandles, upFeatures);
    assert.ok(upKnn !== null);
    assert.ok(upKnn.pUp > upKnn.pDown);
    assert.ok(upKnn.expectedReturn > 0);

    const downCandles = makeCandles(60, -1);
    const downFeatures = extractFeatures(downCandles)!;
    const downKnn = predictKnnEuclidean(downCandles, downFeatures);
    assert.ok(downKnn !== null);
    assert.ok(downKnn.pDown > downKnn.pUp);
    assert.ok(downKnn.expectedReturn < 0);
  });

  it("integrates with predictDirection and adds knnEuclidean contribution", () => {
    const candles = makeCandles(60, 1);
    const features = extractFeatures(candles)!;
    const forecast = predictDirection({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "5m",
      features,
      candles,
      candleCount: candles.length,
      lastCandleTime: candles[candles.length - 1]!.closeTime,
      freshnessMs: 100,
      dataSource: "binance_public",
      dataQuality: "healthy"
    });

    assert.ok(forecast.modelName.endsWith("+knn"));
    assert.ok(forecast.contributions.some((c) => c.feature === "knnEuclidean"));
  });
});
