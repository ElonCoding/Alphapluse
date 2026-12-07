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
  "45": "45m",
  "45M": "45m",
  "60": "1h",
  "1H": "1h",
  "120": "2h",
  "2H": "2h",
  "180": "3h",
  "3H": "3h",
  "240": "4h",
  "4H": "4h",
  "360": "6h",
  "6H": "6h",
  "480": "8h",
  "8H": "8h",
  "720": "12h",
  "12H": "12h",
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

const FIAT_CURRENCIES = new Set([
  "USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF",
  "SGD", "HKD", "CNH", "CNY", "INR", "MXN", "ZAR", "TRY",
  "SEK", "NOK", "PLN", "DKK", "KRW", "TWD", "THB", "BRL"
]);

const EXCHANGE_TO_YAHOO_SUFFIX: Record<string, string> = {
  NSE: ".NS",
  BSE: ".BO",
  TSX: ".TO",
  TSXV: ".V",
  ASX: ".AX",
  LSE: ".L",
  LON: ".L",
  HKEX: ".HK",
  TSE: ".T",
  JPX: ".T",
  XETR: ".DE",
  FWB: ".DE",
  ETR: ".DE",
  EURONEXT: ".PA",
  EPA: ".PA",
  AMS: ".AS",
  MIL: ".MI",
  BME: ".MC",
  SWX: ".SW",
  SIX: ".SW",
  KRX: ".KS",
  KOSDAQ: ".KQ",
  TWSE: ".TW",
  SGX: ".SI",
  BIST: ".IS",
  BMFBOVESPA: ".SA",
  B3: ".SA",
  MXSE: ".MX",
  BMV: ".MX"
};

const KNOWN_YAHOO_ALIASES: Record<string, string> = {
  SPX: "^GSPC",
  SP500: "^GSPC",
  US500: "^GSPC",
  SPX500: "^GSPC",
  NDX: "^NDX",
  NAS100: "^NDX",
  US100: "^NDX",
  USTEC: "^NDX",
  DJI: "^DJI",
  US30: "^DJI",
  DJ30: "^DJI",
  RUT: "^RUT",
  US2000: "^RUT",
  VIX: "^VIX",
  DXY: "DX-Y.NYB",
  NIFTY: "^NSEI",
  NIFTY50: "^NSEI",
  BANKNIFTY: "^NSEBANK",
  NIFTYBANK: "^NSEBANK",
  SENSEX: "^BSESN",
  DAX: "^GDAXI",
  GER40: "^GDAXI",
  DE40: "^GDAXI",
  FTSE: "^FTSE",
  UK100: "^FTSE",
  NI225: "^N225",
  JP225: "^N225",
  N225: "^N225",
  HSI: "^HSI",
  HK50: "^HSI",
  XAUUSD: "GC=F",
  GOLD: "GC=F",
  XAGUSD: "SI=F",
  SILVER: "SI=F",
  USOIL: "CL=F",
  WTI: "CL=F",
  WTICOUSD: "CL=F",
  UKOIL: "BZ=F",
  BRENT: "BZ=F",
  BCOUSD: "BZ=F",
  NGAS: "NG=F",
  NATGAS: "NG=F",
  COPPER: "HG=F"
};

const FOREX_EXCHANGES = new Set([
  "FX", "FX_IDC", "OANDA", "FOREXCOM", "PEPPERSTONE", "ICMARKETS", "EIGHTCAP", "SAXOBANK"
]);

const CRYPTO_EXCHANGES = new Set([
  "BINANCE", "BINANCEUS", "COINBASE", "BYBIT", "OKX", "KRAKEN", "KUCOIN", "GATEIO", "BITFINEX", "BITGET", "MEXC"
]);

const yahooSearchCache = new Map<string, string>();

export function mapSymbolToYahoo(rawSymbol: string, exchange?: string): string | null {
  const ex = (exchange ?? "").trim().toUpperCase();
  const withoutPrefix = rawSymbol.includes(":")
    ? rawSymbol.split(":").pop() ?? rawSymbol
    : rawSymbol;
  const trimmed = withoutPrefix.trim().toUpperCase();
  if (!trimmed) return null;

  // Handle TradingView continuous futures like ES1!, ES2!, NQ1!, CL1!, GC1!
  const futuresMatch = trimmed.match(/^([A-Z]{1,4})\d*!$/);
  if (futuresMatch) {
    return `${futuresMatch[1]}=F`;
  }

  const withoutOtc = trimmed.replace(/\s*\(?\bOTC\)?$/i, "").trim();
  const withoutPerpSuffix = withoutOtc.replace(/(?:\.(?:P|PERP)|[-_]?(?:SWAP|PERP))$/i, "");
  const cleanedAlphaNum = withoutPerpSuffix.replace(/[^A-Z0-9._-]/g, "");
  if (!cleanedAlphaNum) return null;

  if (KNOWN_YAHOO_ALIASES[cleanedAlphaNum]) {
    return KNOWN_YAHOO_ALIASES[cleanedAlphaNum]!;
  }

  // Forex pairs (e.g. EURUSD, USDJPY, GBPJPY)
  const bare = cleanedAlphaNum.replace(/[._-]/g, "");
  if (bare.length === 6) {
    const base = bare.slice(0, 3);
    const quote = bare.slice(3, 6);
    if (FIAT_CURRENCIES.has(base) && FIAT_CURRENCIES.has(quote)) {
      return `${bare}=X`;
    }
  }
  if (FOREX_EXCHANGES.has(ex) && /^[A-Z]{6}$/.test(bare)) {
    return `${bare}=X`;
  }

  // Crypto pairs (e.g. BTCUSDT, ETHUSD, SOLUSDC, ETHBTC)
  const withoutPerp = bare.replace(/(PERP)$/, "");
  for (const q of ["USDT", "USDC", "BUSD", "FDUSD", "USD"]) {
    if (withoutPerp.endsWith(q) && withoutPerp.length > q.length + 1) {
      const base = withoutPerp.slice(0, -q.length);
      if (q !== "USD" || !FIAT_CURRENCIES.has(base)) {
        return `${base}-USD`;
      }
    }
  }
  if (CRYPTO_EXCHANGES.has(ex)) {
    for (const q of ["BTC", "ETH", "BNB", "EUR", "TRY"]) {
      if (withoutPerp.endsWith(q) && withoutPerp.length > q.length + 1) {
        const base = withoutPerp.slice(0, -q.length);
        return `${base}-${q}`;
      }
    }
  }

  // International exchange suffix mapping
  const suffix = EXCHANGE_TO_YAHOO_SUFFIX[ex];
  if (suffix) {
    if (cleanedAlphaNum.endsWith(suffix.toUpperCase())) {
      return cleanedAlphaNum;
    }
    return `${cleanedAlphaNum}${suffix}`;
  }

  // If already has an international suffix like RELIANCE.NS, keep as-is
  if (/\.[A-Z]{1,3}$/.test(cleanedAlphaNum) && !/\.(P|PERP|A|B|C)$/i.test(cleanedAlphaNum)) {
    return cleanedAlphaNum;
  }

  // US share classes like BRK.B -> BRK-B
  return cleanedAlphaNum.replace(/\./g, "-");
}

export function mapIntervalToYahoo(tvInterval: string): {
  interval: string;
  range: string;
  sourceBarMs: number;
  targetBarMs: number;
} {
  const mapped = mapIntervalToBinance(tvInterval);
  const targetBarMs = intervalToMs(mapped);
  switch (mapped) {
    case "1m":
      return { interval: "1m", range: "5d", sourceBarMs: 60_000, targetBarMs };
    case "3m":
      return { interval: "1m", range: "5d", sourceBarMs: 60_000, targetBarMs };
    case "5m":
      return { interval: "5m", range: "1mo", sourceBarMs: 300_000, targetBarMs };
    case "15m":
      return { interval: "15m", range: "1mo", sourceBarMs: 900_000, targetBarMs };
    case "30m":
      return { interval: "30m", range: "1mo", sourceBarMs: 1_800_000, targetBarMs };
    case "45m":
      return { interval: "15m", range: "1mo", sourceBarMs: 900_000, targetBarMs };
    case "1h":
      return { interval: "60m", range: "6mo", sourceBarMs: 3_600_000, targetBarMs };
    case "2h":
    case "4h":
      return { interval: "60m", range: "6mo", sourceBarMs: 3_600_000, targetBarMs };
    case "3h":
    case "6h":
    case "8h":
    case "12h":
      return { interval: "60m", range: "1y", sourceBarMs: 3_600_000, targetBarMs };
    case "1d":
      return { interval: "1d", range: "1y", sourceBarMs: 86_400_000, targetBarMs };
    case "1w":
      return { interval: "1wk", range: "5y", sourceBarMs: 604_800_000, targetBarMs };
    default:
      return { interval: "5m", range: "1mo", sourceBarMs: 300_000, targetBarMs: 300_000 };
  }
}

export function resampleCandles(
  candles: readonly Candle[],
  targetBarMs: number,
  nowMs = Date.now()
): Candle[] {
  if (candles.length === 0) return [];
  const buckets = new Map<number, Candle>();

  for (const c of candles) {
    const bucketOpen = Math.floor(c.openTime / targetBarMs) * targetBarMs;
    const bucketClose = bucketOpen + targetBarMs - 1;
    const existing = buckets.get(bucketOpen);
    if (!existing) {
      buckets.set(bucketOpen, {
        openTime: bucketOpen,
        closeTime: bucketClose,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        isFinal: bucketClose <= nowMs
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.openTime - b.openTime);
}

export function parseYahooChart(
  raw: unknown,
  sourceBarMs: number,
  targetBarMs: number,
  nowMs = Date.now()
): Candle[] {
  const chart = (raw as { chart?: { result?: Array<Record<string, unknown>> } } | null)?.chart;
  const result = chart?.result?.[0];
  if (!result) return [];

  const timestamps = result.timestamp;
  const indicators = result.indicators as { quote?: Array<Record<string, unknown>> } | undefined;
  const quote = indicators?.quote?.[0];
  if (!Array.isArray(timestamps) || !quote) return [];

  const opens = Array.isArray(quote.open) ? quote.open : [];
  const highs = Array.isArray(quote.high) ? quote.high : [];
  const lows = Array.isArray(quote.low) ? quote.low : [];
  const closes = Array.isArray(quote.close) ? quote.close : [];
  const volumes = Array.isArray(quote.volume) ? quote.volume : [];

  const candles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = Number(timestamps[i]);
    const close = closes[i] !== null && closes[i] !== undefined ? Number(closes[i]) : Number.NaN;
    if (!Number.isFinite(ts) || !Number.isFinite(close) || close <= 0) continue;

    const openRaw = opens[i] !== null && opens[i] !== undefined ? Number(opens[i]) : close;
    const highRaw = highs[i] !== null && highs[i] !== undefined ? Number(highs[i]) : close;
    const lowRaw = lows[i] !== null && lows[i] !== undefined ? Number(lows[i]) : close;
    const volRaw = volumes[i] !== null && volumes[i] !== undefined ? Number(volumes[i]) : 0;

    const open = Number.isFinite(openRaw) && openRaw > 0 ? openRaw : close;
    const high = Number.isFinite(highRaw) && highRaw > 0 ? Math.max(highRaw, open, close) : Math.max(open, close);
    const low = Number.isFinite(lowRaw) && lowRaw > 0 ? Math.min(lowRaw, open, close) : Math.min(open, close);
    const volume = Number.isFinite(volRaw) && volRaw >= 0 ? volRaw : 0;

    const openTime = ts * 1000;
    const closeTime = openTime + sourceBarMs - 1;

    candles.push({
      openTime,
      closeTime,
      open,
      high,
      low,
      close,
      volume,
      isFinal: closeTime <= nowMs
    });
  }

  candles.sort((a, b) => a.openTime - b.openTime);
  const finalSeries = targetBarMs > sourceBarMs
    ? resampleCandles(candles, targetBarMs, nowMs)
    : candles;

  return finalSeries.slice(-150);
}

export function mapSymbolToBinance(rawSymbol: string, exchange?: string): string | null {
  const ex = (exchange ?? "").toUpperCase();
  if (ex && ["NASDAQ", "NYSE", "AMEX", "NSE", "BSE", "FX", "OANDA", "SP", "TVC"].includes(ex)) {
    return null;
  }

  const withoutPrefix = rawSymbol.includes(":")
    ? rawSymbol.split(":").pop() ?? rawSymbol
    : rawSymbol;
  const withoutOtc = withoutPrefix.replace(/\s*\(?\bOTC\)?$/i, "").trim();
  const withoutPerpSuffix = withoutOtc.replace(/(?:\.(?:P|PERP)|[-_]?(?:SWAP|PERP))$/i, "");
  const cleaned = withoutPerpSuffix.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  if (!cleaned || cleaned.length < 4) return null;

  for (const q of KNOWN_QUOTES) {
    if (cleaned.endsWith(q) && cleaned.length > q.length) {
      return cleaned;
    }
  }

  // Common TradingView crypto shorthand like BTCUSD -> BTCUSDT
  if (cleaned.endsWith("USD") && cleaned.length >= 5) {
    const base = cleaned.slice(0, -3);
    if (
      (CRYPTO_EXCHANGES.has(ex) && !FIAT_CURRENCIES.has(base)) ||
      ["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE", "AVAX", "LINK", "MATIC", "ARB", "OP"].includes(base)
    ) {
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
    if (!Number.isFinite(price) || price <= 0) return this.getCandles(key, timestampMs);
    const list = this.buckets.get(key) ?? [];
    for (const c of list) {
      if (!c.isFinal && c.closeTime <= timestampMs) {
        c.isFinal = true;
      }
    }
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

  getCandles(key: string, nowMs = Date.now()): Candle[] {
    const list = this.buckets.get(key) ?? [];
    for (const c of list) {
      if (!c.isFinal && c.closeTime <= nowMs) {
        c.isFinal = true;
      }
    }
    return list;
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

function createTimeoutSignal(ms = 8000): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(ms)
    : undefined;
}

async function fetchYahooChartRaw(
  yahooSymbol: string,
  interval: string,
  range: string,
  fetchImpl: typeof fetch
): Promise<unknown | null> {
  const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
  for (const host of hosts) {
    const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
    try {
      const signal = createTimeoutSignal(8000);
      const resp = await fetchImpl(url, {
        credentials: "omit",
        headers: { Accept: "application/json" },
        ...(signal ? { signal } : {})
      });
      if (resp.ok) {
        return await resp.json();
      }
      // On 400/404 (invalid/unknown symbol), no need to retry query2
      if (resp.status === 400 || resp.status === 404) {
        return null;
      }
    } catch {
      // Try backup host
    }
  }
  return null;
}

async function searchYahooSymbol(
  rawSymbol: string,
  exchange: string,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const ex = exchange.toUpperCase();
  const cacheKey = `${ex}:${rawSymbol.toUpperCase()}`;
  const cached = yahooSearchCache.get(cacheKey);
  if (cached) return cached;

  const rawQuery = rawSymbol.includes(":")
    ? rawSymbol.split(":").pop() ?? rawSymbol
    : rawSymbol;
  const query = rawQuery.replace(/\.(P|PERP)$/i, "").replace(/\s*\/\s*/g, "-").trim();
  const preferredSuffix = EXCHANGE_TO_YAHOO_SUFFIX[ex]?.toUpperCase();
  const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

  for (const host of hosts) {
    const url = `${host}/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=5&newsCount=0`;
    try {
      const signal = createTimeoutSignal(6000);
      const resp = await fetchImpl(url, {
        credentials: "omit",
        headers: { Accept: "application/json" },
        ...(signal ? { signal } : {})
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        quotes?: Array<{ symbol?: string; exchange?: string }>;
      };
      const quotes = (json?.quotes ?? []).filter(
        (q): q is { symbol: string; exchange?: string } =>
          typeof q.symbol === "string" && q.symbol.length > 0
      );
      const matched =
        (preferredSuffix
          ? quotes.find((q) => q.symbol.toUpperCase().endsWith(preferredSuffix))
          : undefined) ?? quotes[0];
      if (matched?.symbol) {
        yahooSearchCache.set(cacheKey, matched.symbol);
        return matched.symbol;
      }
      return null;
    } catch {
      // Try backup host
    }
  }
  return null;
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
    const binanceHosts = [
      "https://api.binance.com",
      "https://data-api.binance.vision"
    ];

    for (const host of binanceHosts) {
      const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${encodeURIComponent(binanceInterval)}&limit=100`;
      try {
        const signal = createTimeoutSignal(8000);
        const resp = await fetchImpl(url, {
          credentials: "omit",
          headers: { Accept: "application/json" },
          ...(signal ? { signal } : {})
        });
        if (resp.ok) {
          const json = await resp.json();
          const candles = parseBinanceKlines(json, now);
          const finalized = candles.filter((c) => c.isFinal);
          if (finalized.length >= 30) {
            const lastFinal = finalized[finalized.length - 1];
            const barMs = intervalToMs(binanceInterval);
            const freshnessMs = lastFinal ? Math.max(0, now - lastFinal.closeTime) : Number.MAX_SAFE_INTEGER;
            const isStale = freshnessMs > barMs * 3 + 30_000;

            return {
              candles,
              dataSource: "binance_public",
              dataQuality: isStale ? "stale" : "healthy",
              freshnessMs
            };
          }
        }
      } catch {
        // Try backup Binance host or fall through to Yahoo Finance / DOM fallback cleanly
      }
    }
  }

  if (params.preferPublicFeed) {
    const yahooSpec = mapIntervalToYahoo(params.interval);
    const cacheKey = `${params.exchange.toUpperCase()}:${params.symbol.toUpperCase()}`;
    const initialSymbol = yahooSearchCache.get(cacheKey) ?? mapSymbolToYahoo(params.symbol, params.exchange);

    let candles: Candle[] = [];
    if (initialSymbol) {
      const raw = await fetchYahooChartRaw(initialSymbol, yahooSpec.interval, yahooSpec.range, fetchImpl);
      if (raw) {
        candles = parseYahooChart(raw, yahooSpec.sourceBarMs, yahooSpec.targetBarMs, now);
      }
    }

    let finalized = candles.filter((c) => c.isFinal);
    if (finalized.length < 30) {
      const searchedSymbol = await searchYahooSymbol(params.symbol, params.exchange, fetchImpl);
      if (searchedSymbol && searchedSymbol !== initialSymbol) {
        const raw = await fetchYahooChartRaw(searchedSymbol, yahooSpec.interval, yahooSpec.range, fetchImpl);
        if (raw) {
          candles = parseYahooChart(raw, yahooSpec.sourceBarMs, yahooSpec.targetBarMs, now);
          finalized = candles.filter((c) => c.isFinal);
        }
      }
    }

    if (finalized.length >= 30) {
      const lastFinal = finalized[finalized.length - 1]!;
      const freshnessMs = Math.max(0, now - lastFinal.closeTime);
      const isLive = freshnessMs <= Math.max(yahooSpec.targetBarMs * 3 + 30_000, 120_000);
      const isStale = freshnessMs > 7 * 86_400_000;

      return {
        candles,
        dataSource: "yahoo_public",
        dataQuality: isStale ? "stale" : isLive ? "healthy" : "degraded",
        freshnessMs
      };
    }
  }

  const bufferKey = `${params.exchange}:${params.symbol}:${params.interval}`;
  const bucketMs = Math.min(intervalToMs(params.interval), 60_000);
  const candles =
    params.lastPrice !== null
      ? params.domBuffer.recordPrice(bufferKey, params.lastPrice, now, bucketMs)
      : params.domBuffer.getCandles(bufferKey, now);

  const finalizedCount = candles.filter((c) => c.isFinal).length;
  return {
    candles,
    dataSource: "dom_fallback",
    dataQuality: finalizedCount >= 30 ? "degraded" : "insufficient",
    freshnessMs: 0,
    note: "Observing live chart DOM prices (no free public kline feed for this symbol)."
  };
}
