import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractFeatures, MIN_FINALIZED_CANDLES } from "../src/engine/features.ts";
import type { Candle } from "../src/types/market.ts";

function makeCandles(count: number, trendPerBar = 0.5): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const base = 100 + i * trendPerBar;
    return {
      openTime: i * 300_000,
      closeTime: (i + 1) * 300_000 - 1,
      open: base - 0.2,
      high: base + 0.6,
      low: base - 0.6,
      close: base,
      volume: 1000 + i * 10,
      isFinal: true
    };
  });
}

describe("extractFeatures", () => {
  it("returns null when finalized candles are below minimum", () => {
    const candles = makeCandles(MIN_FINALIZED_CANDLES - 1);
    assert.equal(extractFeatures(candles), null);
  });

  it("ignores non-finalized intrabar candles to prevent lookahead", () => {
    const candles = makeCandles(MIN_FINALIZED_CANDLES);
    const baseline = extractFeatures(candles);
    assert.ok(baseline !== null);

    // Append an extreme non-finalized candle
    const withIntrabar: Candle[] = [
      ...candles,
      {
        openTime: MIN_FINALIZED_CANDLES * 300_000,
        closeTime: (MIN_FINALIZED_CANDLES + 1) * 300_000 - 1,
        open: 100,
        high: 9999,
        low: 1,
        close: 5000,
        volume: 999999,
        isFinal: false
      }
    ];
    const after = extractFeatures(withIntrabar);
    assert.deepEqual(after, baseline);
  });

  it("extracts finite features on valid uptrend series", () => {
    const features = extractFeatures(makeCandles(40, 0.8));
    if (!features) assert.fail("Expected FeatureVector");
    assert.ok(features.logReturn1 > 0);
    assert.ok(features.emaFastSlowSpread > 0);
    assert.ok(features.rsi14 > 70);
    assert.ok(features.atrNormalized > 0);
  });
});
