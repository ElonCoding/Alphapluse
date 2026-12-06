import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DomPriceBuffer,
  fetchPublicCandles,
  mapIntervalToBinance,
  mapSymbolToBinance,
  parseBinanceKlines
} from "../src/engine/dataSource.ts";

describe("dataSource", () => {
  it("maps TradingView symbols and intervals to Binance Spot", () => {
    assert.equal(mapSymbolToBinance("BINANCE:BTCUSDT", "BINANCE"), "BTCUSDT");
    assert.equal(mapSymbolToBinance("BINANCE:BTCUSDT.P", "BINANCE"), "BTCUSDT");
    assert.equal(mapSymbolToBinance("BTCUSD", "COINBASE"), "BTCUSDT");
    assert.equal(mapSymbolToBinance("NASDAQ:AAPL", "NASDAQ"), null);
    assert.equal(mapIntervalToBinance("60"), "1h");
    assert.equal(mapIntervalToBinance("240"), "4h");
    assert.equal(mapIntervalToBinance("D"), "1d");
  });

  it("parses Binance kline arrays and marks finalized candles", () => {
    const now = 200_000;
    const rows = [
      [100_000, "100.0", "105.0", "99.0", "103.0", "50.5", 159_999],
      [160_000, "103.0", "104.0", "102.0", "103.5", "10.0", 219_999]
    ];
    const candles = parseBinanceKlines(rows, now);
    assert.equal(candles.length, 2);
    assert.equal(candles[0]?.isFinal, true);
    assert.equal(candles[1]?.isFinal, false);
  });

  it("fetches public Binance klines via injected fetch without API keys", async () => {
    const now = 1_700_000_000_000;
    const rows = Array.from({ length: 40 }, (_, i) => {
      const open = now - (40 - i) * 300_000;
      const close = open + 299_999;
      return [open, "90000", "90100", "89900", "90050", "12.3", close];
    });
    const mockFetch = (async () =>
      new Response(JSON.stringify(rows), { status: 200 })) as unknown as typeof fetch;

    const res = await fetchPublicCandles({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "5m",
      lastPrice: 90050,
      preferPublicFeed: true,
      domBuffer: new DomPriceBuffer(),
      fetchFn: mockFetch,
      nowMs: now
    });

    assert.equal(res.dataSource, "binance_public");
    assert.equal(res.dataQuality, "healthy");
    assert.equal(res.candles.length, 40);
  });

  it("falls back to DomPriceBuffer for non-crypto symbols and survives export/import", async () => {
    const domBuffer = new DomPriceBuffer();
    const res = await fetchPublicCandles({
      symbol: "AAPL",
      exchange: "NASDAQ",
      interval: "5m",
      lastPrice: 225.5,
      preferPublicFeed: true,
      domBuffer,
      nowMs: 1_700_000_000_000
    });

    assert.equal(res.dataSource, "dom_fallback");
    assert.equal(res.dataQuality, "insufficient");
    assert.equal(res.candles.length, 1);
    assert.equal(res.candles[0]?.close, 225.5);

    const restored = new DomPriceBuffer();
    restored.importState(domBuffer.exportState());
    const nextRes = await fetchPublicCandles({
      symbol: "AAPL",
      exchange: "NASDAQ",
      interval: "5m",
      lastPrice: 226.0,
      preferPublicFeed: true,
      domBuffer: restored,
      nowMs: 1_700_000_060_000
    });
    assert.equal(nextRes.candles.length, 2);
    assert.equal(nextRes.candles[0]?.isFinal, true);
    assert.equal(nextRes.candles[1]?.close, 226.0);
  });
});
