import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DomPriceBuffer,
  fetchPublicCandles,
  mapIntervalToBinance,
  mapIntervalToYahoo,
  mapSymbolToBinance,
  mapSymbolToYahoo,
  parseBinanceKlines,
  parseYahooChart,
  resampleCandles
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

  it("maps stocks, forex, indices, futures, and crypto to Yahoo Finance symbols", () => {
    assert.equal(mapSymbolToYahoo("NVDA", "UNKNOWN"), "NVDA");
    assert.equal(mapSymbolToYahoo("NASDAQ:AAPL", "NASDAQ"), "AAPL");
    assert.equal(mapSymbolToYahoo("BRK.B", "NYSE"), "BRK-B");
    assert.equal(mapSymbolToYahoo("RELIANCE", "NSE"), "RELIANCE.NS");
    assert.equal(mapSymbolToYahoo("EURUSD", "FX"), "EURUSD=X");
    assert.equal(mapSymbolToYahoo("USDJPY", "UNKNOWN"), "USDJPY=X");
    assert.equal(mapSymbolToYahoo("SPX", "SP"), "^GSPC");
    assert.equal(mapSymbolToYahoo("NIFTY", "NSE"), "^NSEI");
    assert.equal(mapSymbolToYahoo("XAUUSD", "OANDA"), "GC=F");
    assert.equal(mapSymbolToYahoo("ES1!", "CME"), "ES=F");
    assert.equal(mapSymbolToYahoo("ES2!", "CME"), "ES=F");
    assert.equal(mapSymbolToYahoo("BTCUSDT", "BINANCE"), "BTC-USD");
    assert.equal(mapSymbolToYahoo("ETHBTC", "BINANCE"), "ETH-BTC");
    assert.equal(mapIntervalToYahoo("45m").interval, "15m");
    assert.equal(mapIntervalToYahoo("45m").targetBarMs, 2_700_000);
    assert.equal(mapIntervalToYahoo("3h").interval, "60m");
    assert.equal(mapIntervalToYahoo("3h").targetBarMs, 10_800_000);
    assert.equal(mapIntervalToYahoo("4h").interval, "60m");
    assert.equal(mapIntervalToYahoo("4h").targetBarMs, 14_400_000);
  });

  it("parses Yahoo chart JSON, skips null bars, and resamples 60m to 4h", () => {
    const now = 1_700_000_000_000;
    const baseSec = Math.floor((now - 16 * 3_600_000) / 14_400_000) * 14_400;
    const timestamps = Array.from({ length: 8 }, (_, i) => baseSec + i * 3600);
    const closes = [100, 102, null, 104, 105, 103, 106, 108];
    const raw = {
      chart: {
        result: [
          {
            timestamp: timestamps,
            indicators: {
              quote: [
                {
                  open: closes.map((c) => (c === null ? null : c - 1)),
                  high: closes.map((c) => (c === null ? null : c + 2)),
                  low: closes.map((c) => (c === null ? null : c - 2)),
                  close: closes,
                  volume: closes.map((c) => (c === null ? null : 1000))
                }
              ]
            }
          }
        ]
      }
    };

    const resampled = parseYahooChart(raw, 3_600_000, 14_400_000, now);
    assert.equal(resampled.length, 2);
    assert.equal(resampled[0]?.open, 99);
    assert.equal(resampled[0]?.close, 104);
    assert.equal(resampled[0]?.volume, 3000);
    assert.equal(resampled[0]?.isFinal, true);

    const direct = resampleCandles([], 14_400_000, now);
    assert.equal(direct.length, 0);
  });

  it("fetches Yahoo Finance candles for stocks/markets even with UNKNOWN exchange and weekend gap", async () => {
    const now = 1_700_000_000_000;
    // Simulate weekend: last finalized candle was 36 hours ago
    const lastOpenSec = Math.floor((now - 36 * 3_600_000) / 1000);
    const count = 45;
    const timestamps = Array.from({ length: count }, (_, i) => lastOpenSec - (count - 1 - i) * 300);
    const prices = Array.from({ length: count }, (_, i) => 180 + i * 0.25);

    const mockFetch = (async (url: string | URL | Request) => {
      const u = String(url);
      assert.ok(u.includes("query1.finance.yahoo.com/v8/finance/chart/NVDA"));
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                timestamp: timestamps,
                indicators: {
                  quote: [
                    {
                      open: prices,
                      high: prices.map((p) => p + 0.5),
                      low: prices.map((p) => p - 0.5),
                      close: prices,
                      volume: prices.map(() => 50000)
                    }
                  ]
                }
              }
            ]
          }
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const res = await fetchPublicCandles({
      symbol: "NVDA",
      exchange: "UNKNOWN",
      interval: "5m",
      lastPrice: 191,
      preferPublicFeed: true,
      domBuffer: new DomPriceBuffer(),
      fetchFn: mockFetch,
      nowMs: now
    });

    assert.equal(res.dataSource, "yahoo_public");
    assert.equal(res.dataQuality, "degraded");
    assert.equal(res.candles.length, 45);
    assert.ok(res.candles.every((c) => c.isFinal));
  });

  it("falls back to Yahoo search when direct symbol lookup returns 404", async () => {
    const now = 1_700_000_000_000;
    const count = 40;
    const baseSec = Math.floor((now - count * 300_000) / 1000);
    const timestamps = Array.from({ length: count }, (_, i) => baseSec + i * 300);
    const prices = Array.from({ length: count }, (_, i) => 2500 + i);

    const mockFetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/v8/finance/chart/RELIANCE?")) {
        return new Response("Not found", { status: 404 });
      }
      if (u.includes("/v1/finance/search?q=RELIANCE")) {
        return new Response(
          JSON.stringify({ quotes: [{ symbol: "RELIANCE.NS", exchange: "NSI" }] }),
          { status: 200 }
        );
      }
      if (u.includes("/v8/finance/chart/RELIANCE.NS")) {
        return new Response(
          JSON.stringify({
            chart: {
              result: [
                {
                  timestamp: timestamps,
                  indicators: {
                    quote: [
                      {
                        open: prices,
                        high: prices,
                        low: prices,
                        close: prices,
                        volume: prices.map(() => 1000)
                      }
                    ]
                  }
                }
              ]
            }
          }),
          { status: 200 }
        );
      }
      return new Response("Unexpected", { status: 500 });
    }) as unknown as typeof fetch;

    const res = await fetchPublicCandles({
      symbol: "RELIANCE",
      exchange: "UNKNOWN",
      interval: "5m",
      lastPrice: 2540,
      preferPublicFeed: true,
      domBuffer: new DomPriceBuffer(),
      fetchFn: mockFetch,
      nowMs: now
    });

    assert.equal(res.dataSource, "yahoo_public");
    assert.equal(res.dataQuality, "healthy");
    assert.equal(res.candles.length, 40);
  });

  it("fails over Yahoo search to query2 and prefers matching exchange suffix", async () => {
    const now = 1_700_000_000_000;
    const count = 40;
    const baseSec = Math.floor((now - count * 300_000) / 1000);
    const timestamps = Array.from({ length: count }, (_, i) => baseSec + i * 300);
    const prices = Array.from({ length: count }, (_, i) => 1500 + i);

    const mockFetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/v8/finance/chart/BP?")) {
        return new Response("Not found", { status: 404 });
      }
      if (u.includes("query1.finance.yahoo.com/v1/finance/search")) {
        return new Response("Rate limited", { status: 429 });
      }
      if (u.includes("query2.finance.yahoo.com/v1/finance/search")) {
        return new Response(
          JSON.stringify({ quotes: [{ symbol: "BP" }, { symbol: "BP.L" }] }),
          { status: 200 }
        );
      }
      if (u.includes("/v8/finance/chart/BP.L")) {
        return new Response(
          JSON.stringify({
            chart: {
              result: [
                {
                  timestamp: timestamps,
                  indicators: {
                    quote: [
                      {
                        open: prices,
                        high: prices,
                        low: prices,
                        close: prices,
                        volume: prices.map(() => 1000)
                      }
                    ]
                  }
                }
              ]
            }
          }),
          { status: 200 }
        );
      }
      return new Response("Unexpected", { status: 500 });
    }) as unknown as typeof fetch;

    const res = await fetchPublicCandles({
      symbol: "BP",
      exchange: "LSE",
      interval: "5m",
      lastPrice: 1540,
      preferPublicFeed: true,
      domBuffer: new DomPriceBuffer(),
      fetchFn: mockFetch,
      nowMs: now
    });

    assert.equal(res.dataSource, "yahoo_public");
    assert.equal(res.candles.length, 40);
  });

  it("falls back to DomPriceBuffer when public feeds are disabled or unavailable and survives export/import", async () => {
    const domBuffer = new DomPriceBuffer();
    const res = await fetchPublicCandles({
      symbol: "AAPL",
      exchange: "NASDAQ",
      interval: "5m",
      lastPrice: 225.5,
      preferPublicFeed: false,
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
      preferPublicFeed: false,
      domBuffer: restored,
      nowMs: 1_700_000_060_000
    });
    assert.equal(nextRes.candles.length, 2);
    assert.equal(nextRes.candles[0]?.isFinal, true);
    assert.equal(nextRes.candles[1]?.close, 226.0);
  });

  it("fails over Binance from api.binance.com (451) to data-api.binance.vision", async () => {
    const now = 1_700_000_000_000;
    const raw = Array.from({ length: 40 }, (_, i) => {
      const openTime = now - (40 - i) * 300_000;
      return [openTime, "100", "101", "99", "100.5", "10", openTime + 299_999];
    });

    const mockFetch = (async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.startsWith("https://api.binance.com/")) {
        return new Response("Unavailable For Legal Reasons", { status: 451 });
      }
      if (u.startsWith("https://data-api.binance.vision/")) {
        return new Response(JSON.stringify(raw), { status: 200 });
      }
      return new Response("Unexpected", { status: 500 });
    }) as unknown as typeof fetch;

    const res = await fetchPublicCandles({
      symbol: "BTCUSDT",
      exchange: "BINANCE",
      interval: "5m",
      lastPrice: 100.5,
      preferPublicFeed: true,
      domBuffer: new DomPriceBuffer(),
      fetchFn: mockFetch,
      nowMs: now
    });

    assert.equal(res.dataSource, "binance_public");
    assert.equal(res.candles.length, 40);
  });

  it("fails over Yahoo chart from query1 (403) to query2", async () => {
    const now = 1_700_000_000_000;
    const timestamps = Array.from({ length: 40 }, (_, i) => Math.floor((now - (40 - i) * 300_000) / 1000));
    const prices = timestamps.map((_, i) => 180 + i * 0.2);

    const mockFetch = (async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.startsWith("https://query1.finance.yahoo.com/v8/finance/chart/")) {
        return new Response("Forbidden", { status: 403 });
      }
      if (u.startsWith("https://query2.finance.yahoo.com/v8/finance/chart/AAPL")) {
        return new Response(
          JSON.stringify({
            chart: {
              result: [
                {
                  timestamp: timestamps,
                  indicators: {
                    quote: [{ open: prices, high: prices, low: prices, close: prices, volume: prices.map(() => 1000) }]
                  }
                }
              ]
            }
          }),
          { status: 200 }
        );
      }
      return new Response("Unexpected", { status: 500 });
    }) as unknown as typeof fetch;

    const res = await fetchPublicCandles({
      symbol: "AAPL",
      exchange: "NASDAQ",
      interval: "5m",
      lastPrice: 188,
      preferPublicFeed: true,
      domBuffer: new DomPriceBuffer(),
      fetchFn: mockFetch,
      nowMs: now
    });

    assert.equal(res.dataSource, "yahoo_public");
    assert.equal(res.candles.length, 40);
  });

  it("maps perpetual .P suffixes for Yahoo and non-hardcoded crypto USD pairs for Binance", () => {
    assert.equal(mapSymbolToYahoo("BTCUSDT.P", "BYBIT"), "BTC-USD");
    assert.equal(mapSymbolToYahoo("ETHUSDT.PERP", "OKX"), "ETH-USD");
    assert.equal(mapSymbolToBinance("SUIUSD", "COINBASE"), "SUIUSDT");
    assert.equal(mapSymbolToBinance("TONUSD", "KRAKEN"), "TONUSDT");
    assert.equal(mapSymbolToBinance("EURUSD", "COINBASE"), null);
  });

  it("marks expired DomPriceBuffer bars as finalized when time advances", () => {
    const buf = new DomPriceBuffer();
    const t0 = 1_700_000_000_000;
    buf.recordPrice("TEST:SYM:1m", 100, t0, 60_000);
    assert.equal(buf.getCandles("TEST:SYM:1m", t0 + 10_000)[0]?.isFinal, false);
    assert.equal(buf.getCandles("TEST:SYM:1m", t0 + 65_000)[0]?.isFinal, true);
  });
});
