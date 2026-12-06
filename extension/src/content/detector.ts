import type { ChartContext } from "../types/market.ts";

export interface DocumentLike {
  title: string;
  location: { href: string; search: string };
  querySelector(selector: string): { textContent: string | null } | null;
  querySelectorAll?(selector: string): ArrayLike<{ textContent: string | null }>;
}

export function parsePriceText(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[,\s$€£¥]/g, "").trim();
  const match = cleaned.match(/^-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function normalizeInterval(raw: string | null | undefined): string {
  if (!raw) return "5m";
  const cleaned = raw.trim().toUpperCase();
  if (/^\d+$/.test(cleaned)) {
    const mins = Number.parseInt(cleaned, 10);
    if (mins === 60) return "1h";
    if (mins === 120) return "2h";
    if (mins === 240) return "4h";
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

export function parseTradingViewTitle(title: string): {
  symbol: string | null;
  exchange: string | null;
  lastPrice: number | null;
  interval: string | null;
} {
  // Examples:
  // "BTCUSDT 91,240.50 ▲ +1.24% — TradingView"
  // "BINANCE:BTCUSDT · 15m · TradingView"
  // "AAPL 225.10 ▼ -0.45% — TradingView"
  const stripped = title.replace(/\s*[—|-]\s*TradingView.*$/i, "").trim();
  if (!stripped) {
    return { symbol: null, exchange: null, lastPrice: null, interval: null };
  }

  let exchange: string | null = null;
  let symbol: string | null = null;
  let lastPrice: number | null = null;
  let interval: string | null = null;

  const tokens = stripped.split(/[\s·]+/).filter(Boolean);
  for (const tok of tokens) {
    if (!symbol && /^[A-Z0-9._-]+:[A-Z0-9._-]+$/i.test(tok)) {
      const [ex, sym] = tok.split(":");
      exchange = ex ? ex.toUpperCase() : null;
      symbol = sym ? sym.toUpperCase() : null;
      continue;
    }
    if (!symbol && /^[A-Z][A-Z0-9._-]{1,14}$/.test(tok)) {
      symbol = tok.toUpperCase();
      continue;
    }
    if (lastPrice === null && /^[\d,]+(\.\d+)?$/.test(tok)) {
      lastPrice = parsePriceText(tok);
      continue;
    }
    if (interval === null && /^(\d+[mhdw]|1D|1W|D|W)$/i.test(tok)) {
      interval = normalizeInterval(tok);
    }
  }

  return { symbol, exchange, lastPrice, interval };
}

function pickFirstText(doc: DocumentLike, selectors: string[]): string | null {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const txt = el?.textContent?.trim();
    if (txt) return txt;
  }
  return null;
}

export function detectChartFromDocument(doc: DocumentLike, nowMs = Date.now()): ChartContext | null {
  const urlParams = new URLSearchParams(doc.location.search);
  const urlSymbol = urlParams.get("symbol");
  const urlInterval = urlParams.get("interval");

  const headerSymbolText = pickFirstText(doc, [
    "#header-toolbar-symbol-search",
    "[data-name='legend-source-title']",
    "[data-qa-id='symbol-header']",
    ".titleWrapper-l31H9iuA"
  ]);

  const headerIntervalText = pickFirstText(doc, [
    "#header-toolbar-intervals [aria-checked='true']",
    "#header-toolbar-intervals button[data-active='true']",
    "[data-name='time-interval-menu']",
    "[data-qa-id='interval-header']"
  ]);

  const domPriceText = pickFirstText(doc, [
    "[data-name='legend-series-item'] [class*='valueValue']",
    ".price-qWcO4bp9",
    "[data-qa-id='last-price']"
  ]);

  const titleParsed = parseTradingViewTitle(doc.title);

  let rawSymbol = urlSymbol ?? headerSymbolText ?? titleParsed.symbol;
  if (!rawSymbol) return null;

  rawSymbol = rawSymbol.trim().toUpperCase();
  let exchange = titleParsed.exchange ?? "UNKNOWN";
  let symbol = rawSymbol;

  if (rawSymbol.includes(":")) {
    const parts = rawSymbol.split(":");
    exchange = parts[0] || exchange;
    symbol = parts[1] || symbol;
  }

  // Clean non-symbol trailing text if header selector captured extra words
  symbol = symbol.split(/\s+/)[0] ?? symbol;
  if (!symbol || symbol.length < 2) return null;

  const interval = normalizeInterval(urlInterval ?? headerIntervalText ?? titleParsed.interval);
  const lastPrice = parsePriceText(domPriceText) ?? titleParsed.lastPrice;

  return {
    symbol,
    rawSymbol,
    exchange,
    interval,
    lastPrice,
    ohlcvFromDom: lastPrice !== null ? { close: lastPrice } : null,
    detectedAt: nowMs,
    sourceUrl: doc.location.href
  };
}
