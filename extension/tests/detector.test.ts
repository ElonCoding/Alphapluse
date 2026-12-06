import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectChartFromDocument,
  normalizeInterval,
  parsePriceText,
  parseTradingViewTitle,
  type DocumentLike
} from "../src/content/detector.ts";

describe("TradingView detector", () => {
  it("parses price strings with commas and currency symbols", () => {
    assert.equal(parsePriceText("91,240.50"), 91240.5);
    assert.equal(parsePriceText("$225.40"), 225.4);
    assert.equal(parsePriceText("n/a"), null);
  });

  it("normalizes TradingView intervals", () => {
    assert.equal(normalizeInterval("5"), "5m");
    assert.equal(normalizeInterval("60"), "1h");
    assert.equal(normalizeInterval("240"), "4h");
    assert.equal(normalizeInterval("D"), "1d");
    assert.equal(normalizeInterval("15m"), "15m");
  });

  it("parses TradingView document titles", () => {
    const a = parseTradingViewTitle("BTCUSDT 91,240.50 ▲ +1.24% — TradingView");
    assert.equal(a.symbol, "BTCUSDT");
    assert.equal(a.lastPrice, 91240.5);

    const b = parseTradingViewTitle("BINANCE:SOLUSDT · 15m · TradingView");
    assert.equal(b.exchange, "BINANCE");
    assert.equal(b.symbol, "SOLUSDT");
    assert.equal(b.interval, "15m");
  });

  it("detects chart context from URL and DOM selectors", () => {
    const mockDoc: DocumentLike = {
      title: "BTCUSDT 92,100.00 — TradingView",
      location: {
        href: "https://www.tradingview.com/chart/abc/?symbol=BINANCE:BTCUSDT&interval=15",
        search: "?symbol=BINANCE:BTCUSDT&interval=15"
      },
      querySelector(sel: string) {
        if (sel === "#header-toolbar-symbol-search") return { textContent: "BTCUSDT" };
        if (sel === "[data-name='legend-series-item'] [class*='valueValue']") {
          return { textContent: "92,100.25" };
        }
        return null;
      }
    };

    const ctx = detectChartFromDocument(mockDoc, 1_700_000_000_000);
    if (!ctx) assert.fail("Expected ChartContext");
    assert.equal(ctx.symbol, "BTCUSDT");
    assert.equal(ctx.exchange, "BINANCE");
    assert.equal(ctx.interval, "15m");
    assert.equal(ctx.lastPrice, 92100.25);
  });

  it("returns null when no chart symbol is present", () => {
    const emptyDoc: DocumentLike = {
      title: "TradingView — Track All Markets",
      location: { href: "https://www.tradingview.com/", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(emptyDoc), null);
  });
});
