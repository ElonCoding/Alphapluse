import type { Candle, DataQualityStatus, DataSourceKind } from "../types/market.ts";

export interface CandleFetchResult {
  candles: Candle[];
  dataSource: DataSourceKind;
  dataQuality: DataQualityStatus;
  freshnessMs: number;
  note?: string;
}

const TV_TO_BINANCE_INTERVAL: Record<string, string> = {
  "1": "1m",
  "1M": "1m",
  "3": "3m",
  "3M": "3m",
  "5": "5m",
  "5M": "5m",
  "15": "15m",
  "15M": "15m",
  "30": "30m",
  "30M": "30m",
  "60": "1h",
  "1H": "1h",
  "120": "2h",
  "2H": "2h",
  "240": "4h",
  "4H": "4h",
  "D": "1d",
  "1D": "1d",
  "W": "1w",
  "1W": "1w"
};

export function mapIntervalToBinance(tvInterval: string): string {
  const cleaned = tvInterval.trim().toUpperCase();
  if (TV_TO_BINANCE_INTERVAL[cleaned]) {
    return TV_TO_BINANCE_INTERVAL[cleaned]!;
  }
  const lower = tvInterval.trim().toLowerCase();
  if (/^\d+[mhdw]$/.test(lower)) {
    return lower;
  }
  return "5m";
}

export function intervalToMs(interval: string): number {
  const mapped = mapIntervalToBinance(interval);
  const unit = mapped.slice(-1);
  const value = Number.parseInt(mapped.slice(0, -1), 10) || 5;
  switch (unit) {
    case "m":
      return value * 60_000;
    case "h":
      return value * 3_600_000;
    case "d":
      return value * 86_400_000;
    case "w":
      return value * 604_800_000;
    default:
      return 300_000;
  }
}

const KNOWN_QUOTES = ["USDT", "USDC", "BUSD", "FDUSD", "BTC", "ETH", "BNB", "EUR", "TRY"];

export function mapSymbolToBinance(rawSymbol: string, exchange?: string): string | null {
  const ex = (exchange ?? "").toUpperCase();
  if (ex && ["NASDAQ", "NYSE", "AMEX", "NSE", "BSE", "FX", "OANDA", "SP", "TVC"].includes(ex)) {
    return null;
  }

  const withoutPrefix = rawSymbol.includes(":")
    ? rawSymbol.split(":").pop() ?? rawSymbol
    : rawSymbol;
  const withoutPerpSuffix = withoutPrefix.replace(/\.(P|PERP)$/i, "");
  const cleaned = withoutPerpSuffix.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  if (!cleaned || cleaned.length < 4) return null;

  for (const q of KNOWN_QUOTES) {
    if (cleaned.endsWith(q) && cleaned.length > q.length) {
      return cleaned;
    }
  }

  // Common TradingView crypto shorthand like BTCUSD -> BTCUSDT
  if (cleaned.endsWith("USD") && cleaned.length >= 6) {
    const base = cleaned.slice(0, -3);
    if (["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE", "AVAX", "LINK", "MATIC", "ARB", "OP"].includes(base)) {
      return `${base}USDT`;
    }
  }

  return null;
}

export function parseBinanceKlines(raw: unknown, nowMs = Date.now()): Candle[] {
  if (!Array.isArray(raw)) return [];
  const candles: Candle[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 7) continue;
    const openTime = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    const closeTime = Number(row[6]);

    if (
      !Number.isFinite(openTime) ||
      !Number.isFinite(closeTime) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      close <= 0
    ) {
      continue;
    }

    candles.push({
      openTime,
      closeTime,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
      isFinal: closeTime <= nowMs
    });
  }
  return candles.sort((a, b) => a.openTime - b.openTime);
}

export class DomPriceBuffer {
  private readonly buckets = new Map<string, Candle[]>();

  recordPrice(key: string, price: number, timestampMs: number, bucketMs = 60_000): Candle[] {
    if (!Number.isFinite(price) || price <= 0) return this.getCandles(key);
    const list = this.buckets.get(key) ?? [];
    const openTime = Math.floor(timestampMs / bucketMs) * bucketMs;
    const closeTime = openTime + bucketMs - 1;
    const last = list[list.length - 1];

    if (last && last.openTime === openTime) {
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
      last.close = price;
      last.volume += 1;
    } else {
      if (last) {
        last.isFinal = true;
      }
      list.push({
        openTime,
        closeTime,
        open: price,
        high: price,
        low: price,
        close: price,
        volume: 1,
        isFinal: false
      });
      if (list.length > 150) {
        list.shift();
      }
    }

    this.buckets.set(key, list);
    return list;
  }

  getCandles(key: string): Candle[] {
    return this.buckets.get(key) ?? [];
  }

  exportState(): Record<string, Candle[]> {
    const out: Record<string, Candle[]> = {};
    for (const [k, v] of this.buckets.entries()) {
      out[k] = v;
    }
    return out;
  }

  importState(state: Record<string, Candle[]> | null | undefined): void {
    if (!state || typeof state !== "object") return;
    const entries = Object.entries(state).slice(-12);
    for (const [key, list] of entries) {
      if (Array.isArray(list)) {
        this.buckets.set(key, list.slice(-150));
      }
    }
  }
}

export async function fetchPublicCandles(params: {
  symbol: string;
  exchange: string;
  interval: string;
  lastPrice: number | null;
  preferPublicFeed: boolean;
  domBuffer: DomPriceBuffer;
  fetchFn?: typeof fetch;
  nowMs?: number;
}): Promise<CandleFetchResult> {
  const now = params.nowMs ?? Date.now();
  const fetchImpl = params.fetchFn ?? fetch;
  const binanceSymbol = params.preferPublicFeed
    ? mapSymbolToBinance(params.symbol, params.exchange)
    : null;

  if (binanceSymbol) {
    const binanceInterval = mapIntervalToBinance(params.interval);
    const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${encodeURIComponent(binanceInterval)}&limit=100`;

    try {
      const signal =
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(8000)
          : undefined;
      const resp = await fetchImpl(url, signal ? { signal } : undefined);
      if (resp.ok) {
        const json = await resp.json();
        const candles = parseBinanceKlines(json, now);
        const finalized = candles.filter((c) => c.isFinal);
        const lastFinal = finalized[finalized.length - 1];
        const barMs = intervalToMs(binanceInterval);
        const freshnessMs = lastFinal ? Math.max(0, now - lastFinal.closeTime) : Number.MAX_SAFE_INTEGER;
        const isStale = freshnessMs > barMs * 3 + 30_000;

        return {
          candles,
          dataSource: "binance_public",
          dataQuality: finalized.length < 30 ? "insufficient" : isStale ? "stale" : "healthy",
          freshnessMs
        };
      }
    } catch {
      // Fall through to DOM fallback cleanly
    }
  }

  const bufferKey = `${params.exchange}:${params.symbol}:${params.interval}`;
  const bucketMs = Math.min(intervalToMs(params.interval), 60_000);
  const candles =
    params.lastPrice !== null
      ? params.domBuffer.recordPrice(bufferKey, params.lastPrice, now, bucketMs)
      : params.domBuffer.getCandles(bufferKey);

  const finalizedCount = candles.filter((c) => c.isFinal).length;
  return {
    candles,
    dataSource: "dom_fallback",
    dataQuality: finalizedCount >= 30 ? "degraded" : "insufficient",
    freshnessMs: 0,
    note: "Observing live TradingView DOM prices (no free public kline feed for this symbol)."
  };
}
