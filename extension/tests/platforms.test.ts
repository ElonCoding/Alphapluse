import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectChartFromDocument,
  detectIntervalAndPriceFromDocument,
  hasTradingChartEvidence,
  parseChartTitle,
  type DocumentLike
} from "../src/content/detector.ts";
import { mapSymbolToBinance, mapSymbolToYahoo } from "../src/engine/dataSource.ts";
import {
  buildOriginPattern,
  detectPlatformFromUrl,
  formatGenericPlatformName,
  isCustomDomainEnabled,
  isPlatformEnabled,
  isSupportedPlatformUrl,
  normalizeCustomDomain,
  SUPPORTED_PLATFORMS
} from "../src/engine/platforms.ts";

describe("multi-platform registry and detection", () => {
  it("recognizes major trading and charting platforms from URLs", () => {
    assert.equal(detectPlatformFromUrl("https://www.tradingview.com/chart/")?.id, "tradingview");
    assert.equal(detectPlatformFromUrl("https://www.binance.com/en/trade/BTC_USDT")?.id, "binance");
    assert.equal(detectPlatformFromUrl("https://www.bybit.com/trade/usdt/ETHUSDT")?.id, "bybit");
    assert.equal(detectPlatformFromUrl("https://www.okx.com/trade-spot/btc-usdt")?.id, "okx");
    assert.equal(detectPlatformFromUrl("https://www.coinbase.com/advanced-trade/spot/BTC-USD")?.id, "coinbase");
    assert.equal(detectPlatformFromUrl("https://finance.yahoo.com/quote/AAPL/")?.id, "yahoo_finance");
    assert.equal(detectPlatformFromUrl("https://www.investing.com/equities/apple-computer-inc")?.id, "investing");
    assert.equal(detectPlatformFromUrl("https://dexscreener.com/solana/abc")?.id, "dexscreener");
    assert.equal(detectPlatformFromUrl("https://finviz.com/quote.ashx?t=NVDA")?.id, "finviz");
    assert.equal(detectPlatformFromUrl("https://kite.zerodha.com/chart/ext/ciq")?.id, "zerodha");
    assert.equal(detectPlatformFromUrl("https://polymarket.com/event/fed-rate")?.id, "polymarket");

    assert.equal(detectPlatformFromUrl("https://example.com/"), null);
    assert.equal(isSupportedPlatformUrl("https://www.binance.com/en/trade/BTC_USDT"), true);
    assert.equal(isSupportedPlatformUrl("https://example.com/"), false);
    assert.ok(SUPPORTED_PLATFORMS.length >= 20);
  });

  it("checks platform enablement settings accurately", () => {
    assert.equal(isPlatformEnabled("binance", undefined), true);
    assert.equal(isPlatformEnabled("binance", ["tradingview", "binance"]), true);
    assert.equal(isPlatformEnabled("binance", ["tradingview"]), false);
    assert.equal(isPlatformEnabled("generic", ["tradingview"]), true);
  });

  it("parses titles across multiple platforms", () => {
    const binance = parseChartTitle("91,240.50 | BTCUSDT | Binance Spot");
    assert.equal(binance.symbol, "BTCUSDT");
    assert.equal(binance.lastPrice, 91240.5);

    const yahoo = parseChartTitle("Apple Inc. (AAPL) 225.40 - Yahoo Finance");
    assert.equal(yahoo.symbol, "AAPL");
    assert.equal(yahoo.lastPrice, 225.4);

    const okx = parseChartTitle("SOL-USDT 195.20 | OKX");
    assert.equal(okx.symbol, "SOL-USDT");
    assert.equal(okx.lastPrice, 195.2);
  });

  it("detects chart context on Binance", () => {
    const doc: DocumentLike = {
      title: "91,240.50 | BTCUSDT | Binance Spot",
      location: {
        href: "https://www.binance.com/en/trade/BTC_USDT?type=spot",
        search: "?type=spot"
      },
      querySelector(sel: string) {
        if (sel === "[class*='showPrice']") return { textContent: "91,245.00" };
        return null;
      }
    };

    const ctx = detectChartFromDocument(doc, 1_700_000_000_000);
    if (!ctx) assert.fail("Expected ChartContext for Binance");
    assert.equal(ctx.platformId, "binance");
    assert.equal(ctx.platformName, "Binance");
    assert.equal(ctx.symbol, "BTCUSDT");
    assert.equal(ctx.exchange, "BINANCE");
    assert.equal(ctx.lastPrice, 91245);
  });

  it("detects chart context on Bybit and OKX from URL", () => {
    const bybitDoc: DocumentLike = {
      title: "Bybit",
      location: {
        href: "https://www.bybit.com/trade/usdt/ETHUSDT",
        search: ""
      },
      querySelector: () => null
    };
    const bybitCtx = detectChartFromDocument(bybitDoc, 1_700_000_000_000);
    if (!bybitCtx) assert.fail("Expected ChartContext for Bybit");
    assert.equal(bybitCtx.platformId, "bybit");
    assert.equal(bybitCtx.symbol, "ETHUSDT");
    assert.equal(bybitCtx.exchange, "BYBIT");

    const okxDoc: DocumentLike = {
      title: "OKX",
      location: {
        href: "https://www.okx.com/trade-spot/sol-usdt",
        search: ""
      },
      querySelector: () => null
    };
    const okxCtx = detectChartFromDocument(okxDoc, 1_700_000_000_000);
    if (!okxCtx) assert.fail("Expected ChartContext for OKX");
    assert.equal(okxCtx.platformId, "okx");
    assert.equal(okxCtx.symbol, "SOLUSDT");
    assert.equal(okxCtx.exchange, "OKX");
  });

  it("detects chart context on Yahoo Finance and Finviz", () => {
    const yahooDoc: DocumentLike = {
      title: "Apple Inc. (AAPL) Stock Price, News, Quote & History - Yahoo Finance",
      location: {
        href: "https://finance.yahoo.com/quote/AAPL/",
        search: ""
      },
      querySelector(sel: string) {
        if (sel === "[data-testid='qsp-price']") return { textContent: "228.52" };
        return null;
      }
    };
    const yahooCtx = detectChartFromDocument(yahooDoc, 1_700_000_000_000);
    if (!yahooCtx) assert.fail("Expected ChartContext for Yahoo Finance");
    assert.equal(yahooCtx.platformId, "yahoo_finance");
    assert.equal(yahooCtx.platformName, "Yahoo Finance");
    assert.equal(yahooCtx.symbol, "AAPL");
    assert.equal(yahooCtx.lastPrice, 228.52);

    const finvizDoc: DocumentLike = {
      title: "NVDA NVIDIA Corporation Stock Quote - Finviz",
      location: {
        href: "https://finviz.com/quote.ashx?t=NVDA",
        search: "?t=NVDA"
      },
      querySelector: () => null
    };
    const finvizCtx = detectChartFromDocument(finvizDoc, 1_700_000_000_000);
    if (!finvizCtx) assert.fail("Expected ChartContext for Finviz");
    assert.equal(finvizCtx.platformId, "finviz");
    assert.equal(finvizCtx.symbol, "NVDA");
  });

  it("prefers parenthesized tickers and canonical URLs over all-caps company words", () => {
    const nvdaParsed = parseChartTitle(
      "NVIDIA Corporation (NVDA) Stock Price, News, Quote & History - Yahoo Finance"
    );
    assert.equal(nvdaParsed.symbol, "NVDA");

    const spxParsed = parseChartTitle("S&P 500 (^GSPC) Charts, Data & News - Yahoo Finance");
    assert.equal(spxParsed.symbol, "^GSPC");

    const nvdaDoc: DocumentLike = {
      title: "NVIDIA Corporation (NVDA) Stock Price, News, Quote & History - Yahoo Finance",
      location: {
        href: "https://finance.yahoo.com/quote/NVDA/",
        search: ""
      },
      querySelector: () => null
    };
    const nvdaCtx = detectChartFromDocument(nvdaDoc, 1_700_000_000_000);
    assert.equal(nvdaCtx?.symbol, "NVDA");
    assert.equal(nvdaCtx?.platformId, "yahoo_finance");
  });

  it("handles OKX trailing slashes, Bybit USDC, Zerodha NSE, and swap/perp dataSource mapping", () => {
    const okxTrailing: DocumentLike = {
      title: "OKX",
      location: { href: "https://www.okx.com/trade-spot/btc-usdt/", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(okxTrailing)?.symbol, "BTCUSDT");

    const bybitUsdc: DocumentLike = {
      title: "Bybit",
      location: { href: "https://www.bybit.com/trade/usdc/BTC-PERP", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(bybitUsdc)?.symbol, "BTCPERP");

    const zerodhaDoc: DocumentLike = {
      title: "RELIANCE - Kite",
      location: { href: "https://kite.zerodha.com/chart/ext/ciq/NSE/RELIANCE/12345", search: "" },
      querySelector: () => null
    };
    const zerodhaCtx = detectChartFromDocument(zerodhaDoc);
    assert.equal(zerodhaCtx?.platformId, "zerodha");
    assert.equal(zerodhaCtx?.exchange, "NSE");
    assert.equal(zerodhaCtx?.symbol, "RELIANCE");

    assert.equal(mapSymbolToBinance("ETH-USDT-SWAP", "OKX"), "ETHUSDT");
    assert.equal(mapSymbolToYahoo("ETH-USDT-SWAP", "OKX"), "ETH-USD");
  });

  it("normalizes custom domains and formats generic platform names", () => {
    assert.equal(normalizeCustomDomain("https://app.hyperliquid.xyz/trade/BTC"), "app.hyperliquid.xyz");
    assert.equal(normalizeCustomDomain("  DYDX.EXCHANGE  "), "dydx.exchange");
    assert.equal(normalizeCustomDomain("not a domain"), null);
    assert.equal(normalizeCustomDomain("localhost"), null);
    assert.equal(buildOriginPattern("app.hyperliquid.xyz"), "*://app.hyperliquid.xyz/*");
    assert.equal(formatGenericPlatformName("https://app.hyperliquid.xyz/trade/BTC"), "hyperliquid.xyz");
    assert.equal(formatGenericPlatformName("https://trade.dydx.exchange/trade/ETH-USD"), "dydx.exchange");
  });

  it("detects chart context on arbitrary unlisted trading platforms (generic fallback)", () => {
    const hyperliquidDoc: DocumentLike = {
      title: "BTC-USD | Hyperliquid",
      location: {
        href: "https://app.hyperliquid.xyz/trade/BTC",
        search: ""
      },
      querySelector(sel: string) {
        if (sel === "[data-testid='mark-price']") return { textContent: "92,150.25" };
        return null;
      }
    };
    const hlCtx = detectChartFromDocument(hyperliquidDoc, 1_700_000_000_000);
    if (!hlCtx) assert.fail("Expected ChartContext for Hyperliquid");
    assert.equal(hlCtx.platformId, "generic");
    assert.equal(hlCtx.platformName, "hyperliquid.xyz");
    assert.equal(hlCtx.symbol, "BTC-USD");
    assert.equal(hlCtx.lastPrice, 92150.25);

    const genericQueryDoc: DocumentLike = {
      title: "Broker Web Terminal",
      location: {
        href: "https://terminal.mybroker.com/chart?pair=EUR_USD&tf=15m",
        search: "?pair=EUR_USD&tf=15m"
      },
      querySelector: () => null
    };
    const brokerCtx = detectChartFromDocument(genericQueryDoc, 1_700_000_000_000);
    if (!brokerCtx) assert.fail("Expected ChartContext for generic broker query");
    assert.equal(brokerCtx.platformId, "generic");
    assert.equal(brokerCtx.platformName, "terminal.mybroker.com");
    assert.equal(brokerCtx.symbol, "EUR_USD");
    assert.equal(brokerCtx.interval, "15m");

    const colonTitle = parseChartTitle("AAPL: $225.40 — SomeBroker");
    assert.equal(colonTitle.symbol, "AAPL");
    assert.equal(colonTitle.lastPrice, 225.4);

    const nonTradingPage: DocumentLike = {
      title: "Markets Overview - SomeSite",
      location: {
        href: "https://somesite.com/markets/overview",
        search: ""
      },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(nonTradingPage), null);
  });

  it("handles multi-segment pairs, singular/plural routes, hash SPAs, SYMBOL:EXCHANGE, and category stop-words", () => {
    const multiSegDoc: DocumentLike = {
      title: "Spot Market",
      location: {
        href: "https://someexchange.com/markets/btc/usd",
        search: ""
      },
      querySelector: () => null
    };
    const multiSegCtx = detectChartFromDocument(multiSegDoc);
    assert.equal(multiSegCtx?.symbol, "BTC-USD");

    const pluralQuoteDoc: DocumentLike = {
      title: "Apple Quote",
      location: {
        href: "https://www.cnbc.com/quotes/AAPL",
        search: ""
      },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(pluralQuoteDoc)?.symbol, "AAPL");

    const googleFinDoc: DocumentLike = {
      title: "Apple Inc Stock Price",
      location: {
        href: "https://www.google.com/finance/quote/AAPL:NASDAQ",
        search: ""
      },
      querySelector: () => null
    };
    const gfCtx = detectChartFromDocument(googleFinDoc);
    assert.equal(gfCtx?.symbol, "AAPL");
    assert.equal(gfCtx?.exchange, "NASDAQ");

    const hashSpaDoc: DocumentLike = {
      title: "Perp DEX",
      location: {
        href: "https://app.gmx.io/#/trade/BTC-USD",
        search: ""
      },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(hashSpaDoc)?.symbol, "BTC-USD");

    const categoryPage: DocumentLike = {
      title: "Browse Stocks",
      location: {
        href: "https://somesite.com/markets/stocks",
        search: ""
      },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(categoryPage), null);
  });

  it("supports Binomo and other broker/options platforms without false-positive title symbols", () => {
    assert.equal(detectPlatformFromUrl("https://binomo.com/trading")?.id, "binomo");
    assert.equal(detectPlatformFromUrl("https://qxbroker.com/en/trade")?.id, "quotex");
    assert.equal(detectPlatformFromUrl("https://pocketoption.com/en/cabinet/")?.id, "pocketoption");
    assert.equal(detectPlatformFromUrl("https://olymptrade.com/platform")?.id, "olymptrade");
    assert.equal(detectPlatformFromUrl("https://iqoption.com/traderoom")?.id, "iqoption");
    assert.equal(detectPlatformFromUrl("https://app.deriv.com/")?.id, "deriv");

    assert.equal(isCustomDomainEnabled("https://www.mybroker.com/trade", ["mybroker.com"]), true);
    assert.equal(isCustomDomainEnabled("https://google.com/", ["mybroker.com"]), false);

    // Binomo page with no symbol yet must NOT return "BINOMO" as symbol
    const binomoEmpty: DocumentLike = {
      title: "Binomo — Online trading platform",
      location: { href: "https://binomo.com/trading", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(binomoEmpty), null);

    // Binomo page with OTC pair in DOM, 15s interval, and live price
    const binomoLive: DocumentLike = {
      title: "Binomo — Online trading platform",
      location: { href: "https://binomo.com/trading", search: "" },
      querySelector(sel: string) {
        if (sel === "[class*='asset-name']") return { textContent: "EUR/USD (OTC)" };
        if (sel === "[class*='timeframe'][class*='active']") return { textContent: "15s" };
        if (sel === "[class*='current-price']") return { textContent: "1.08542" };
        return null;
      }
    };
    const binomoCtx = detectChartFromDocument(binomoLive, 1_700_000_000_000);
    if (!binomoCtx) assert.fail("Expected ChartContext for Binomo");
    assert.equal(binomoCtx.platformId, "binomo");
    assert.equal(binomoCtx.platformName, "Binomo");
    assert.equal(binomoCtx.symbol, "EUR/USD");
    assert.equal(binomoCtx.interval, "1m");
    assert.equal(binomoCtx.lastPrice, 1.08542);

    // Generic unlisted trading platform using DOM scanner + canvas
    const genericCanvasBroker: DocumentLike = {
      title: "WebTrader",
      location: { href: "https://custombroker.io/platform", search: "" },
      querySelector(sel: string) {
        if (sel === "canvas") return { textContent: "" };
        return null;
      },
      querySelectorAll(sel: string) {
        if (sel.includes("asset")) {
          return [{ textContent: "82%" }, { textContent: "GBP/USD" }];
        }
        return [];
      }
    };
    const genericCtx = detectChartFromDocument(genericCanvasBroker, 1_700_000_000_000);
    if (!genericCtx) assert.fail("Expected ChartContext for generic canvas broker");
    assert.equal(genericCtx.platformId, "generic");
    assert.equal(genericCtx.symbol, "GBP/USD");

    // Non-trading page must still return null
    const nonTrading: DocumentLike = {
      title: "Google Search",
      location: { href: "https://www.google.com/search?q=eur+usd", search: "?q=eur+usd" },
      querySelector: () => null,
      querySelectorAll: () => [{ textContent: "EUR/USD" }]
    };
    assert.equal(detectChartFromDocument(nonTrading), null);
  });

  it("handles Binomo payout percentages, OTC Yahoo mapping, and avoids non-trading title false positives", () => {
    // Binomo asset button with payout percentage & OTC
    const binomoPayoutDoc: DocumentLike = {
      title: "Binomo: Online Trading Platform",
      location: { href: "https://binomo.com/trading", search: "" },
      querySelector(sel: string) {
        if (sel === "canvas") return { textContent: "" };
        if (sel === "[class*='timeframe'][class*='active']") return { textContent: "5s" };
        if (sel === "[class*='current-price']") return { textContent: "1.09120" };
        return null;
      },
      querySelectorAll(sel: string) {
        if (sel.includes("asset")) {
          return [{ textContent: "EUR/USD (OTC) 84%" }];
        }
        return [];
      }
    };
    const binomoPayoutCtx = detectChartFromDocument(binomoPayoutDoc, 1_700_000_000_000);
    if (!binomoPayoutCtx) assert.fail("Expected ChartContext for Binomo with payout %");
    assert.equal(binomoPayoutCtx.symbol, "EUR/USD");
    assert.equal(binomoPayoutCtx.interval, "1m");
    assert.equal(binomoPayoutCtx.lastPrice, 1.0912);

    // Broker landing/demo title stop-words
    const quotexDemo: DocumentLike = {
      title: "Quotex: FREE Demo",
      location: { href: "https://qxbroker.com/en/trade", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(quotexDemo), null);

    // Non-trading pages with acronyms or leading "A" must NOT trigger generic detection
    const awsDoc: DocumentLike = {
      title: "AWS Management Console",
      location: { href: "https://console.aws.amazon.com/console/home", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(awsDoc), null);

    const guideDoc: DocumentLike = {
      title: "A Guide to TypeScript",
      location: { href: "https://example.com/blog/ts-guide", search: "" },
      querySelector: () => null
    };
    assert.equal(detectChartFromDocument(guideDoc), null);

    // Canvas game without trading URL or trading DOM must not pass hasTradingChartEvidence
    const canvasGame: DocumentLike = {
      title: "Canvas Game",
      location: { href: "https://example.com/play", search: "" },
      querySelector(sel: string) {
        if (sel === "canvas") return { textContent: "" };
        return null;
      }
    };
    assert.equal(hasTradingChartEvidence(canvasGame), false);

    // Unlisted broker with canvas + trading route passes hasTradingChartEvidence
    const unlistedBroker: DocumentLike = {
      title: "MyBroker",
      location: { href: "https://mybroker.io/traderoom", search: "" },
      querySelector(sel: string) {
        if (sel === "canvas") return { textContent: "" };
        if (sel === "[class*='timeframe'][class*='active']") return { textContent: "1m" };
        if (sel === "[class*='current-price']") return { textContent: "1.2650" };
        return null;
      }
    };
    assert.equal(hasTradingChartEvidence(unlistedBroker), true);
    const meta = detectIntervalAndPriceFromDocument(unlistedBroker);
    assert.equal(meta.interval, "1m");
    assert.equal(meta.lastPrice, 1.265);

    // OTC symbols map cleanly for Yahoo Finance
    assert.equal(mapSymbolToYahoo("EUR/USD (OTC)", "UNKNOWN"), "EURUSD=X");
    assert.equal(mapSymbolToYahoo("GOLD (OTC)", "UNKNOWN"), "GC=F");
  });
});
