import {
  detectPlatformFromUrl,
  formatGenericPlatformName,
  type TradingPlatformId
} from "../engine/platforms.ts";
import type { ChartContext } from "../types/market.ts";

export interface DocumentLike {
  title: string;
  location: { href: string; search: string };
  querySelector(selector: string): { textContent: string | null } | null;
  querySelectorAll?(selector: string): ArrayLike<{ textContent: string | null }>;
}

export function parsePriceText(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[,\s$€£¥₹]/g, "").trim();
  const match = cleaned.match(/^-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function normalizeInterval(raw: string | null | undefined): string {
  if (!raw) return "5m";
  const trimmed = raw.trim().toUpperCase();
  const secMatch = trimmed.match(/^(\d+)\s*S(?:EC(?:OND)?S?)?$/);
  if (secMatch) {
    const secs = Number.parseInt(secMatch[1]!, 10);
    return secs >= 60 ? `${Math.round(secs / 60)}m` : "1m";
  }
  const minMatch = trimmed.match(/^(\d+)\s*MIN(?:UTE)?S?$/);
  if (minMatch) return `${minMatch[1]}m`;
  const hourMatch = trimmed.match(/^(\d+)\s*H(?:OUR)?S?$/);
  if (hourMatch) return `${hourMatch[1]}h`;
  const cleaned = trimmed.replace(/\s+/g, "");
  if (/^\d+$/.test(cleaned)) {
    const mins = Number.parseInt(cleaned, 10);
    if (mins === 60) return "1h";
    if (mins === 120) return "2h";
    if (mins === 180) return "3h";
    if (mins === 240) return "4h";
    if (mins === 360) return "6h";
    if (mins === 480) return "8h";
    if (mins === 720) return "12h";
    return `${mins}m`;
  }
  if (/^\d+[MHDW]$/.test(cleaned)) {
    const unit = cleaned.slice(-1).toLowerCase();
    const num = cleaned.slice(0, -1);
    return `${num}${unit}`;
  }
  if (cleaned === "D" || cleaned === "1D") return "1d";
  if (cleaned === "W" || cleaned === "1W") return "1w";
  return "5m";
}

const PLATFORM_TITLE_SUFFIX_RE =
  /\s*[—|-]\s*(?:TradingView|Binomo|Quotex|Pocket\s*Option|Olymp\s*Trade|IQ\s*Option|Deriv|Exness|eToro|Hyperliquid|dYdX|Binance(?:\s+Spot|\s+Futures)?|Bybit|OKX|Coinbase(?:\s+Advanced)?|Kraken(?:\s+Pro)?|KuCoin|Bitget|Gate\.io|MEXC|Yahoo\s+Finance|Investing\.com|DEX\s*Screener|GeckoTerminal|Finviz|Barchart|Zerodha\s*Kite|Kite|Groww|Upstox|Robinhood|Webull|Polymarket).*$/i;

const TITLE_STOP_WORDS = new Set([
  "LIVE",
  "CHART",
  "SPOT",
  "FUTURES",
  "PERPETUAL",
  "PRICE",
  "STOCK",
  "QUOTE",
  "USD",
  "TRACK",
  "ALL",
  "MARKETS",
  "TRADE",
  "TRADING",
  "TRADINGVIEW",
  "BINOMO",
  "QUOTEX",
  "POCKET",
  "OPTION",
  "OPTIONS",
  "OLYMP",
  "IQOPTION",
  "DERIV",
  "EXNESS",
  "ONLINE",
  "BROKER",
  "BINARY",
  "REAL",
  "DEMO",
  "ACCOUNT",
  "DASHBOARD",
  "PROFIT",
  "PAYOUT",
  "BINANCE",
  "BYBIT",
  "OKX",
  "COINBASE",
  "KRAKEN",
  "KUCOIN",
  "BITGET",
  "MEXC",
  "FINVIZ",
  "BARCHART",
  "ZERODHA",
  "KITE",
  "GROWW",
  "UPSTOX",
  "ROBINHOOD",
  "WEBULL",
  "POLYMARKET",
  "INVESTING",
  "BUY",
  "SELL",
  "NEW",
  "TOP",
  "HOT",
  "PRO",
  "DEX",
  "CEX",
  "PERP",
  "SWAP",
  "APP",
  "WEB",
  "FOR",
  "THE",
  "AND",
  "WITH",
  "HOME",
  "LOGIN",
  "TERMINAL",
  "PLATFORM",
  "EXCHANGE",
  "CRYPTO",
  "OVERVIEW",
  "NEWS",
  "DATA",
  "HISTORY",
  "OANDA",
  "DYDX",
  "HYPERLIQUID",
  "DERIBIT",
  "HTX",
  "BITSTAMP",
  "GEMINI",
  "ETORO",
  "SCHWAB",
  "FIDELITY",
  "DEGIRO",
  "TRADING212",
  "MOOMOO",
  "DHAN",
  "FYERS",
  "CTRADER",
  "METATRADER",
  "FREE",
  "SIGN",
  "REGISTER",
  "DEPOSIT",
  "WITHDRAW",
  "BONUS",
  "TOURNAMENT",
  "CONTEST",
  "VIP",
  "ANALYTICS",
  "SUPPORT",
  "HELP",
  "WALLET",
  "BALANCE",
  "ASSETS",
  "ASSET",
  "CFD",
  "FOREX",
  "COMMODITIES",
  "CONSOLE",
  "DOCS",
  "DOCUMENTATION",
  "TUTORIAL",
  "GUIDE",
  "BLOG",
  "ARTICLE",
  "VIDEOS",
  "SEARCH",
  "MAIL",
  "INBOX",
  "SETTINGS",
  "PROFILE",
  "STATUS",
  "CLOUD"
]);

export function parseChartTitle(title: string): {
  symbol: string | null;
  exchange: string | null;
  lastPrice: number | null;
  interval: string | null;
} {
  const stripped = title.replace(PLATFORM_TITLE_SUFFIX_RE, "").trim();
  if (!stripped) {
    return { symbol: null, exchange: null, lastPrice: null, interval: null };
  }

  let exchange: string | null = null;
  let symbol: string | null = null;
  let parenSymbol: string | null = null;
  let lastPrice: number | null = null;
  let interval: string | null = null;

  const tokens = stripped.split(/[\s·|]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    const isParen = tok.startsWith("(") && tok.endsWith(")");
    const rawUnparen = isParen ? tok.slice(1, -1) : tok;
    const unparen = rawUnparen.endsWith(":") ? rawUnparen.slice(0, -1) : rawUnparen;
    if (!symbol && /^[A-Z0-9._-]+:[A-Z0-9._/!-]+$/i.test(unparen)) {
      const [ex, sym] = unparen.split(":");
      exchange = ex ? ex.toUpperCase() : null;
      symbol = sym ? sym.toUpperCase() : null;
      continue;
    }
    if (!symbol && i === 0 && /^\d{3,6}$/.test(tok) && tokens.length > 1) {
      symbol = tok;
      continue;
    }
    const isIntervalToken = /^(\d+[mhdw]|1D|1W|D|W)$/i.test(unparen);
    if (
      isParen &&
      !parenSymbol &&
      !isIntervalToken &&
      !TITLE_STOP_WORDS.has(unparen.toUpperCase()) &&
      /^\^?[A-Z0-9][A-Z0-9._/!-]{0,16}$/i.test(unparen)
    ) {
      parenSymbol = unparen.toUpperCase();
      continue;
    }
    if (
      !symbol &&
      !isIntervalToken &&
      !TITLE_STOP_WORDS.has(unparen.toUpperCase()) &&
      ((i === 0 && /^[A-Z]$/.test(tok)) || /^[A-Z][A-Z0-9._/!-]{1,16}$/.test(unparen))
    ) {
      symbol = unparen.toUpperCase();
      continue;
    }
    const priceCandidate = tok.replace(/^[$€£¥₹]/, "");
    if (lastPrice === null && /^[\d,]+(\.\d+)?$/.test(priceCandidate)) {
      lastPrice = parsePriceText(tok);
      continue;
    }
    const cleanTok = tok.replace(/[()]/g, "");
    if (interval === null && /^(\d+[mhdw]|1D|1W|D|W)$/i.test(cleanTok)) {
      interval = normalizeInterval(cleanTok);
    }
  }

  // Prefer explicit parenthesized ticker (e.g. "NVIDIA Corporation (NVDA)", "S&P 500 (^GSPC)")
  if (parenSymbol) {
    symbol = parenSymbol;
  }

  return { symbol, exchange, lastPrice, interval };
}

export function parseTradingViewTitle(title: string): {
  symbol: string | null;
  exchange: string | null;
  lastPrice: number | null;
  interval: string | null;
} {
  return parseChartTitle(title);
}

function pickFirstText(doc: DocumentLike, selectors: string[]): string | null {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const txt = el?.textContent?.trim();
    if (txt) return txt;
  }
  return null;
}

interface UrlExtraction {
  symbol: string | null;
  exchange: string | null;
  interval: string | null;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const GENERIC_ROUTE_STOP_WORDS = new Set([
  "OVERVIEW",
  "SCREENER",
  "NEWS",
  "PRICES",
  "MARKETS",
  "MARKET",
  "ALL",
  "HOME",
  "LOGIN",
  "SIGNUP",
  "SPOT",
  "FUTURES",
  "PERP",
  "PERPETUALS",
  "SWAP",
  "SETTINGS",
  "PORTFOLIO",
  "ORDERS",
  "HISTORY",
  "EN",
  "US",
  "LIVE",
  "LIVE-CHARTS",
  "USDT",
  "USDC",
  "USD",
  "STOCKS",
  "CRYPTO",
  "FOREX",
  "EQUITIES",
  "INDICES",
  "COMMODITIES",
  "OPTIONS",
  "TOKENS",
  "COINS",
  "ETF",
  "ETFS",
  "BONDS",
  "DEFI",
  "NFT",
  "NFTS",
  "EXPLORE"
]);

const GENERIC_QUOTE_SUFFIXES = new Set([
  "USD",
  "USDT",
  "USDC",
  "BUSD",
  "EUR",
  "GBP",
  "JPY",
  "BTC",
  "ETH",
  "BNB",
  "SOL",
  "INR",
  "AUD",
  "CAD",
  "CHF"
]);

const KNOWN_EXCHANGE_SUFFIXES = new Set([
  "NASDAQ",
  "NYSE",
  "AMEX",
  "ARCA",
  "BATS",
  "NSE",
  "BSE",
  "LSE",
  "TSX",
  "ASX",
  "HKEX",
  "TSE",
  "BINANCE",
  "COINBASE",
  "BYBIT",
  "OKX",
  "KRAKEN",
  "CRYPTO",
  "INDEX",
  "INDEXSP",
  "INDEXDJX",
  "INDEXNASDAQ",
  "CURRENCY",
  "FX"
]);

function extractGenericPathCandidate(
  routePath: string,
  urlInterval: string | null
): UrlExtraction | null {
  const pathMatch = routePath.match(
    /\/(?:trade|futures|spot|perp|perpetuals|markets?|quotes?|stocks?|crypto|symbols?|exchange|pair|charts?)\/(?:(?:usdt|usdc|usd|spot|inverse|perpetuals)\/)?([^/?#]+)(?:\/([^/?#]+))?/i
  );
  if (!pathMatch?.[1]) return null;

  const candidate = safeDecode(pathMatch[1]).trim().toUpperCase();
  if (
    candidate.length < 1 ||
    candidate.length > 24 ||
    !/^[A-Z0-9^][A-Z0-9._:-]*$/.test(candidate) ||
    GENERIC_ROUTE_STOP_WORDS.has(candidate)
  ) {
    return null;
  }

  if (candidate.includes(":")) {
    const [left, right] = candidate.split(":");
    if (left && right) {
      if (KNOWN_EXCHANGE_SUFFIXES.has(right)) {
        return { symbol: left, exchange: right, interval: urlInterval };
      }
      return { symbol: right, exchange: left, interval: urlInterval };
    }
  }

  const seg2 = pathMatch[2] ? safeDecode(pathMatch[2]).trim().toUpperCase() : null;
  if (seg2 && GENERIC_QUOTE_SUFFIXES.has(seg2) && candidate !== seg2) {
    return {
      symbol: `${candidate}-${seg2}`,
      exchange: null,
      interval: urlInterval
    };
  }

  return {
    symbol: candidate,
    exchange: null,
    interval: urlInterval
  };
}

function extractGenericUrlContext(
  pathname: string,
  hash: string,
  urlParams: URLSearchParams,
  urlInterval: string | null
): UrlExtraction {
  const queryKeys = ["symbol", "pair", "market", "ticker", "instrument", "asset", "coin", "s", "t"];
  for (const key of queryKeys) {
    const val = urlParams.get(key)?.trim();
    if (val && /^[A-Z0-9^._:/!-]{1,24}$/i.test(val) && !GENERIC_ROUTE_STOP_WORDS.has(val.toUpperCase())) {
      return {
        symbol: val.toUpperCase(),
        exchange: null,
        interval: urlInterval
      };
    }
  }

  const fromPath = extractGenericPathCandidate(pathname, urlInterval);
  if (fromPath) return fromPath;

  if (hash.startsWith("#/")) {
    const fromHash = extractGenericPathCandidate(hash.slice(1), urlInterval);
    if (fromHash) return fromHash;
  }

  return { symbol: null, exchange: null, interval: urlInterval };
}

function extractFromPlatformUrl(
  href: string,
  search: string,
  platformId: TradingPlatformId
): UrlExtraction {
  const urlParams = new URLSearchParams(search);
  const urlInterval =
    urlParams.get("interval") ?? urlParams.get("timeframe") ?? urlParams.get("tf");

  if (platformId === "tradingview" || platformId === "generic") {
    const pathSymbolMatch = href.match(/\/symbols\/([A-Z0-9_]+)-([A-Z0-9._!-]+)/i);
    const tvSymbol =
      urlParams.get("symbol") ??
      (pathSymbolMatch ? `${pathSymbolMatch[1]}:${pathSymbolMatch[2]}` : null);
    if (tvSymbol) {
      return { symbol: tvSymbol, exchange: null, interval: urlInterval };
    }
  }

  let pathname = "";
  let hash = "";
  try {
    const parsed = new URL(href);
    pathname = parsed.pathname;
    hash = parsed.hash;
  } catch {
    pathname = href.split("?")[0] ?? "";
  }

  switch (platformId) {
    case "binance": {
      const m = pathname.match(/\/(?:trade|futures)\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[_-]/g, "").toUpperCase() : null,
        exchange: "BINANCE",
        interval: urlInterval
      };
    }
    case "bybit": {
      const m = pathname.match(/\/trade\/(?:usdt|usdc|spot|inverse)\/([A-Z0-9/_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[/_-]/g, "").toUpperCase() : null,
        exchange: "BYBIT",
        interval: urlInterval
      };
    }
    case "okx": {
      const m = pathname.match(/\/trade-(?:spot|swap|futures)\/([a-z0-9-]+?)(?:-swap)?\/?$/i);
      return {
        symbol: m?.[1] ? m[1].replace(/-/g, "").toUpperCase() : null,
        exchange: "OKX",
        interval: urlInterval
      };
    }
    case "coinbase": {
      const m = pathname.match(/\/advanced-trade\/(?:spot|perpetuals|futures)\/([A-Z0-9-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/-/g, "").toUpperCase() : null,
        exchange: "COINBASE",
        interval: urlInterval
      };
    }
    case "kraken": {
      const m = pathname.match(/\/(?:app\/)?trade\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[_-]/g, "").toUpperCase() : null,
        exchange: "KRAKEN",
        interval: urlInterval
      };
    }
    case "kucoin": {
      const m = pathname.match(/\/trade\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[_-]/g, "").toUpperCase() : null,
        exchange: "KUCOIN",
        interval: urlInterval
      };
    }
    case "bitget": {
      const m = pathname.match(/\/(?:spot|futures\/usdt)\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[_-]/g, "").toUpperCase() : null,
        exchange: "BITGET",
        interval: urlInterval
      };
    }
    case "gateio": {
      const m = pathname.match(/\/trade\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[_-]/g, "").toUpperCase() : null,
        exchange: "GATEIO",
        interval: urlInterval
      };
    }
    case "mexc": {
      const m = pathname.match(/\/exchange\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[1] ? m[1].replace(/[_-]/g, "").toUpperCase() : null,
        exchange: "MEXC",
        interval: urlInterval
      };
    }
    case "yahoo_finance": {
      const m = pathname.match(/\/quote\/([^/?#]+)/i);
      const decoded = m?.[1] ? safeDecode(m[1]).toUpperCase() : null;
      return {
        symbol: decoded,
        exchange: null,
        interval: urlInterval
      };
    }
    case "finviz": {
      const ticker = urlParams.get("t");
      return {
        symbol: ticker ? ticker.toUpperCase() : null,
        exchange: null,
        interval: urlInterval
      };
    }
    case "barchart": {
      const m = pathname.match(/\/(?:stocks|futures|forex|crypto)\/quotes\/([^/?#]+)/i);
      return {
        symbol: m?.[1] ? safeDecode(m[1]).toUpperCase() : null,
        exchange: null,
        interval: urlInterval
      };
    }
    case "robinhood": {
      const m = pathname.match(/\/(?:stocks|crypto)\/([A-Z0-9.-]+)/i);
      return {
        symbol: m?.[1] ? m[1].toUpperCase() : null,
        exchange: null,
        interval: urlInterval
      };
    }
    case "webull": {
      const m = pathname.match(/\/quote\/([a-z]+)-([a-z0-9.]+)/i);
      return {
        symbol: m?.[2] ? m[2].toUpperCase() : null,
        exchange: m?.[1] ? m[1].toUpperCase() : null,
        interval: urlInterval
      };
    }
    case "zerodha": {
      const m = pathname.match(/\/chart\/(?:ext\/ciq\/)?(NSE|BSE|MCX|NFO)\/([A-Z0-9_-]+)/i);
      return {
        symbol: m?.[2] ? m[2].toUpperCase() : null,
        exchange: m?.[1] ? m[1].toUpperCase() : "NSE",
        interval: urlInterval
      };
    }
    case "groww":
    case "upstox": {
      return {
        symbol: null,
        exchange: "NSE",
        interval: urlInterval
      };
    }
    default:
      return extractGenericUrlContext(pathname, hash, urlParams, urlInterval);
  }
}

function stripOtcSuffix(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+\d{1,3}(?:\.\d+)?%$/g, "")
    .replace(/\s*\(?\bOTC\)?$/i, "")
    .replace(/\s+\d{1,3}(?:\.\d+)?%$/g, "")
    .trim();
}

const KNOWN_DOM_COMMODITIES = new Set([
  "GOLD",
  "SILVER",
  "OIL",
  "USOIL",
  "UKOIL",
  "BRENT",
  "WTI",
  "SPX",
  "NDX",
  "DJI",
  "DAX",
  "FTSE",
  "NIFTY",
  "BANKNIFTY"
]);

function extractAssetCandidateFromText(rawText: string | null | undefined): string | null {
  if (!rawText) return null;
  const compact = stripOtcSuffix(rawText);
  if (!compact || compact.length > 24 || compact.includes("%")) return null;

  const upper = compact.toUpperCase();
  if (TITLE_STOP_WORDS.has(upper) || GENERIC_ROUTE_STOP_WORDS.has(upper)) return null;

  // Slash pair like "EUR/USD", "EUR / USD", "BTC/USDT", "XAU/USD"
  const slashMatch = upper.match(/^([A-Z0-9]{2,8})\s*\/\s*([A-Z0-9]{2,8})$/);
  if (slashMatch) {
    return `${slashMatch[1]}/${slashMatch[2]}`;
  }

  // Dash/underscore pair like "BTC-USD", "ETH_USDT"
  const sepMatch = upper.match(/^([A-Z0-9]{2,8})[-_]([A-Z0-9]{2,8})$/);
  if (sepMatch) {
    return `${sepMatch[1]}-${sepMatch[2]}`;
  }

  // 6-to-12 char alphanumeric pair like "EURUSD", "BTCUSDT", "ETHUSDC"
  if (/^[A-Z]{6,10}$/.test(upper)) {
    for (const q of GENERIC_QUOTE_SUFFIXES) {
      if (upper.endsWith(q) && upper.length > q.length + 1) {
        return upper;
      }
    }
  }

  if (KNOWN_DOM_COMMODITIES.has(upper)) {
    return upper;
  }

  return null;
}

export function hasTradingChartEvidence(doc: DocumentLike): boolean {
  const hasCanvas = Boolean(doc.querySelector("canvas"));
  if (!hasCanvas) return false;
  const href = doc.location.href.toLowerCase();
  if (/\/(?:trade|trading|chart|charts|terminal|platform|cabinet|traderoom|spot|futures|exchange)\b/.test(href)) {
    return true;
  }
  const hasTimeframe = Boolean(doc.querySelector("[class*='timeframe'], [data-qa*='timeframe'], [data-testid*='timeframe']"));
  const hasAssetOrChart = Boolean(doc.querySelector("[class*='asset'], [class*='pair'], [class*='trading'], [class*='chart'], [data-qa*='asset'], [data-testid*='asset']"));
  return hasTimeframe && hasAssetOrChart;
}

function scanDomForTradingAsset(
  doc: DocumentLike,
  platformId: TradingPlatformId
): string | null {
  if (!doc.querySelectorAll) return null;
  if (platformId === "generic" && !hasTradingChartEvidence(doc)) {
    return null;
  }

  const selector = [
    "[data-qa*='asset']",
    "[data-testid*='asset']",
    "[data-test*='asset']",
    "[class*='asset-name']",
    "[class*='assetName']",
    "[class*='active-asset']",
    "[class*='activeAsset']",
    "[class*='selected-asset']",
    "[class*='selectedAsset']",
    "[class*='pair-name']",
    "[class*='pairName']",
    "[class*='symbol-name']",
    "[class*='symbolName']",
    "[role='tab'][aria-selected='true']",
    "[aria-selected='true']",
    "header button",
    "[class*='header'] button"
  ].join(", ");

  const nodes = doc.querySelectorAll(selector);
  const limit = Math.min(nodes.length, 40);
  for (let i = 0; i < limit; i++) {
    const candidate = extractAssetCandidateFromText(nodes[i]?.textContent);
    if (candidate) return candidate;
  }
  return null;
}

function scanDomForPrice(doc: DocumentLike): number | null {
  if (!doc.querySelectorAll) return null;
  const nodes = doc.querySelectorAll(
    "[class*='current-price'], [class*='currentPrice'], [class*='asset-price'], [class*='assetPrice'], [class*='last-price'], [class*='lastPrice'], [data-qa*='price'], [data-testid*='price']"
  );
  const limit = Math.min(nodes.length, 20);
  for (let i = 0; i < limit; i++) {
    const raw = nodes[i]?.textContent?.trim();
    if (!raw || raw.includes("%")) continue;
    const parsed = parsePriceText(raw);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function detectChartFromDocument(doc: DocumentLike, nowMs = Date.now()): ChartContext | null {
  const platform = detectPlatformFromUrl(doc.location.href);
  const platformId: TradingPlatformId = platform?.id ?? "generic";
  const platformName = platform?.name ?? formatGenericPlatformName(doc.location.href);

  const urlExtracted = extractFromPlatformUrl(doc.location.href, doc.location.search, platformId);
  const urlSymbol = urlExtracted.symbol;
  const urlInterval = urlExtracted.interval;

  const headerSymbolText = pickFirstText(doc, [
    "#header-toolbar-symbol-search",
    "[data-qa-id='symbol-header']",
    "[data-testid='symbol-header']",
    "[data-testid='pair-name']",
    "[data-testid='ticker-symbol']",
    "[data-testid='instrument-name']",
    "[data-testid='market-name']",
    "[data-qa='symbol-name']",
    "[data-qa*='asset-name']",
    "[data-testid*='asset-name']",
    "[class*='asset-name']",
    "[class*='assetName']",
    "[class*='active-asset']",
    "[class*='activeAsset']",
    "[class*='pair-name']",
    "[class*='pairName']",
    "[class*='symbol-name']",
    "[class*='symbolName']"
  ]);

  const legendSymbolText = pickFirstText(doc, [
    "[data-name='legend-source-title']",
    ".titleWrapper-l31H9iuA"
  ]);

  const headerIntervalText = pickFirstText(doc, [
    "#header-toolbar-intervals [aria-checked='true']",
    "#header-toolbar-intervals button[data-active='true']",
    "[data-name='time-interval-menu']",
    "[data-qa-id='interval-header']",
    "[data-testid='interval-active']",
    "[data-qa*='timeframe']",
    "[data-testid*='timeframe']",
    "[class*='timeframe'][class*='active']",
    "[class*='timeframe'][class*='selected']",
    "[class*='interval'][class*='active']"
  ]);

  const domPriceText = pickFirstText(doc, [
    "[data-name='legend-series-item'] [class*='valueValue']",
    ".price-qWcO4bp9",
    "[data-qa-id='last-price']",
    "[data-qa='last-price']",
    "[data-testid='qsp-price']",
    "fin-streamer[data-field='regularMarketPrice']",
    "[data-field='lastPrice']",
    "[data-field='markPrice']",
    "[data-test='instrument-price-last']",
    "[class*='showPrice']",
    "[testid='last-price']",
    "[data-testid='last-price']",
    "[data-testid='mark-price']",
    "[data-testid='index-price']",
    "[data-testid='current-price']",
    "[data-testid='ticker-price']",
    "[data-testid='asset-price']",
    "[class*='current-price']",
    "[class*='currentPrice']",
    "[class*='asset-price']",
    "[class*='assetPrice']"
  ]);

  const cleanedHeaderSymbol = headerSymbolText ? stripOtcSuffix(headerSymbolText) : null;
  const validHeaderSymbol =
    cleanedHeaderSymbol &&
    !TITLE_STOP_WORDS.has(cleanedHeaderSymbol.toUpperCase()) &&
    !GENERIC_ROUTE_STOP_WORDS.has(cleanedHeaderSymbol.toUpperCase())
      ? cleanedHeaderSymbol
      : null;

  const titleParsed = parseChartTitle(doc.title);

  const hasStrongGenericTitle =
    titleParsed.symbol !== null &&
    (titleParsed.exchange !== null ||
      titleParsed.lastPrice !== null ||
      titleParsed.interval !== null ||
      /[/-]/.test(titleParsed.symbol) ||
      titleParsed.symbol.startsWith("^") ||
      /\([A-Z0-9^._/!-]{1,16}\)/i.test(doc.title) ||
      hasTradingChartEvidence(doc));

  const genericTitleSymbol = hasStrongGenericTitle ? titleParsed.symbol : null;

  // On TradingView/generic SPAs, prefer live DOM/title over potentially stale URL query params.
  // On dedicated platform routes (Yahoo Finance, Binance, OKX, Finviz, etc.), prefer canonical URL/header over noisy page titles.
  let rawSymbol =
    platformId === "tradingview"
      ? validHeaderSymbol ?? titleParsed.symbol ?? legendSymbolText ?? urlSymbol
      : platformId === "generic"
      ? validHeaderSymbol ?? genericTitleSymbol ?? legendSymbolText ?? urlSymbol
      : validHeaderSymbol ?? urlSymbol ?? titleParsed.symbol ?? legendSymbolText;

  if (!rawSymbol) {
    rawSymbol = scanDomForTradingAsset(doc, platformId);
  }
  if (!rawSymbol) return null;

  rawSymbol = stripOtcSuffix(rawSymbol).trim().toUpperCase();
  let exchange = titleParsed.exchange ?? urlExtracted.exchange ?? "UNKNOWN";
  let symbol = rawSymbol;

  if (rawSymbol.includes(":")) {
    const parts = rawSymbol.split(":");
    exchange = parts[0] || exchange;
    symbol = parts[1] || symbol;
  } else if (urlSymbol && urlSymbol.includes(":")) {
    const [urlEx, urlSym] = urlSymbol.trim().toUpperCase().split(":");
    if (urlEx && urlSym && urlSym === symbol.replace(/\s*\/\s*/g, "/").split(/\s+/)[0]) {
      exchange = urlEx;
    }
  }

  // Preserve slash-separated pairs like "BTC / USDT" and common spaced index names before trimming trailing words
  const compactSpacedIndex = symbol
    .replace(/^S&P\s*500\b/, "SPX")
    .replace(/^(US|UK|DE|JP|HK)\s+(30|40|50|100|225|500|2000)\b/, "$1$2");
  symbol = compactSpacedIndex.replace(/\s*\/\s*/g, "/").split(/\s+/)[0] ?? compactSpacedIndex;
  if (!symbol || symbol.length < 1) return null;

  const interval = normalizeInterval(headerIntervalText ?? titleParsed.interval ?? urlInterval);
  const lastPrice = parsePriceText(domPriceText) ?? titleParsed.lastPrice ?? scanDomForPrice(doc);

  return {
    symbol,
    rawSymbol,
    exchange,
    interval,
    lastPrice,
    ohlcvFromDom: lastPrice !== null ? { close: lastPrice } : null,
    detectedAt: nowMs,
    sourceUrl: doc.location.href,
    platformId,
    platformName
  };
}

export function detectIntervalAndPriceFromDocument(doc: DocumentLike): {
  interval: string | null;
  lastPrice: number | null;
} {
  const headerIntervalText = pickFirstText(doc, [
    "#header-toolbar-intervals [aria-checked='true']",
    "#header-toolbar-intervals button[data-active='true']",
    "[data-name='time-interval-menu']",
    "[data-qa-id='interval-header']",
    "[data-testid='interval-active']",
    "[data-qa*='timeframe']",
    "[data-testid*='timeframe']",
    "[class*='timeframe'][class*='active']",
    "[class*='timeframe'][class*='selected']",
    "[class*='interval'][class*='active']"
  ]);

  const domPriceText = pickFirstText(doc, [
    "[data-name='legend-series-item'] [class*='valueValue']",
    ".price-qWcO4bp9",
    "[data-qa-id='last-price']",
    "[data-qa='last-price']",
    "[data-testid='qsp-price']",
    "fin-streamer[data-field='regularMarketPrice']",
    "[data-field='lastPrice']",
    "[data-field='markPrice']",
    "[data-test='instrument-price-last']",
    "[class*='showPrice']",
    "[testid='last-price']",
    "[data-testid='last-price']",
    "[data-testid='mark-price']",
    "[data-testid='index-price']",
    "[data-testid='current-price']",
    "[data-testid='ticker-price']",
    "[data-testid='asset-price']",
    "[class*='current-price']",
    "[class*='currentPrice']",
    "[class*='asset-price']",
    "[class*='assetPrice']"
  ]);

  const titleParsed = parseChartTitle(doc.title);
  const urlParams = new URLSearchParams(doc.location.search);
  const urlInterval = urlParams.get("interval") ?? urlParams.get("timeframe") ?? urlParams.get("tf");

  const rawInterval = headerIntervalText ?? titleParsed.interval ?? urlInterval;
  return {
    interval: rawInterval ? normalizeInterval(rawInterval) : null,
    lastPrice: parsePriceText(domPriceText) ?? titleParsed.lastPrice ?? scanDomForPrice(doc)
  };
}
