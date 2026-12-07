import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appendReadingRecord,
  createReadingRecord,
  filterRecordings
} from "../src/engine/recorder.ts";
import type { ForecastResult } from "../src/types/market.ts";

function makeForecast(overrides: Partial<ForecastResult> = {}): ForecastResult {
  return {
    forecastId: "ap_BTCUSDT_15m_1000",
    symbol: "BTCUSDT",
    exchange: "BINANCE",
    interval: "15m",
    signal: "UP",
    confidence: 0.72,
    probabilities: { up: 0.72, down: 0.14, flat: 0.14 },
    expectedReturn: 0.005,
    volatilityEstimate: 0.01,
    regime: "steady_uptrend",
    abstained: false,
    abstainReason: null,
    dataSource: "binance_public",
    dataQuality: "healthy",
    candleCount: 120,
    lastCandleTime: 1_700_000_000_000,
    freshnessMs: 1000,
    modelName: "test",
    modelVersion: "0.1.0",
    contributions: [],
    liveChartPrice: 91250.5,
    tradingStyle: "intraday",
    generatedAt: 1_700_000_000_000,
    ...overrides
  };
}

describe("recorder", () => {
  it("creates reading record preferring liveChartPrice", () => {
    const fc = makeForecast({ liveChartPrice: 91250.5 });
    const rec = createReadingRecord(fc, "scalping");
    assert.equal(rec.symbol, "BTCUSDT");
    assert.equal(rec.interval, "15m");
    assert.equal(rec.tradingStyle, "scalping");
    assert.equal(rec.price, 91250.5);
    assert.equal(rec.signal, "UP");
  });

  it("throttles duplicate verdicts within minIntervalMs unless forced or signal flips", () => {
    const r1 = createReadingRecord(makeForecast({ generatedAt: 1_000_000 }));
    const step1 = appendReadingRecord([], r1);
    assert.equal(step1.added, true);
    assert.equal(step1.recordings.length, 1);

    // Same stream, same signal, 10s later -> throttled
    const r2 = createReadingRecord(makeForecast({ generatedAt: 1_010_000 }));
    const step2 = appendReadingRecord(step1.recordings, r2, { minIntervalMs: 60_000 });
    assert.equal(step2.added, false);
    assert.equal(step2.recordings.length, 1);

    // Same stream, signal flips to DOWN 10s later -> recorded immediately
    const r3 = createReadingRecord(makeForecast({ signal: "DOWN", generatedAt: 1_010_000 }));
    const step3 = appendReadingRecord(step2.recordings, r3, { minIntervalMs: 60_000 });
    assert.equal(step3.added, true);
    assert.equal(step3.recordings.length, 2);

    // Force override -> recorded immediately
    const r4 = createReadingRecord(makeForecast({ signal: "DOWN", generatedAt: 1_012_000 }));
    const step4 = appendReadingRecord(step3.recordings, r4, { force: true });
    assert.equal(step4.added, true);
    assert.equal(step4.recordings.length, 3);
  });

  it("caps recordings at maxItems and filters by symbol/interval/style", () => {
    let list = [] as ReturnType<typeof createReadingRecord>[];
    for (let i = 0; i < 5; i++) {
      const rec = createReadingRecord(
        makeForecast({
          symbol: i % 2 === 0 ? "BTCUSDT" : "AAPL",
          interval: i % 2 === 0 ? "5m" : "4h",
          tradingStyle: i % 2 === 0 ? "scalping" : "swing",
          generatedAt: 1_000_000 + i * 100_000
        })
      );
      list = appendReadingRecord(list, rec, { maxItems: 4 }).recordings;
    }
    assert.equal(list.length, 4);
    const btcOnly = filterRecordings(list, { symbol: "BTCUSDT", tradingStyle: "scalping" });
    assert.ok(btcOnly.every((r) => r.symbol === "BTCUSDT" && r.tradingStyle === "scalping"));
  });
});
