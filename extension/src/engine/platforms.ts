export type TradingPlatformId =
  | "tradingview"
  | "binomo"
  | "quotex"
  | "pocketoption"
  | "olymptrade"
  | "iqoption"
  | "deriv"
  | "binance"
  | "bybit"
  | "okx"
  | "coinbase"
  | "kraken"
  | "kucoin"
  | "bitget"
  | "gateio"
  | "mexc"
  | "yahoo_finance"
  | "investing"
  | "dexscreener"
  | "geckoterminal"
  | "finviz"
  | "barchart"
  | "zerodha"
  | "groww"
  | "upstox"
  | "robinhood"
  | "webull"
  | "etoro"
  | "polymarket"
  | "generic";

export type PlatformCategory =
  | "Charting"
  | "Crypto CEX"
  | "DEX / On-Chain"
  | "Equities & Macro"
  | "Prediction";

export interface PlatformInfo {
  id: TradingPlatformId;
  name: string;
  domains: string[];
  defaultUrl: string;
  category: PlatformCategory;
}

export const SUPPORTED_PLATFORMS: PlatformInfo[] = [
  {
    id: "tradingview",
    name: "TradingView",
    domains: ["tradingview.com"],
    defaultUrl: "https://www.tradingview.com/chart/",
    category: "Charting"
  },
  {
    id: "binomo",
    name: "Binomo",
    domains: ["binomo.com", "binomo2.com", "binomo.in", "binomo.org"],
    defaultUrl: "https://binomo.com/trading",
    category: "Charting"
  },
  {
    id: "quotex",
    name: "Quotex",
    domains: ["quotex.io", "qxbroker.com"],
    defaultUrl: "https://qxbroker.com/en/trade",
    category: "Charting"
  },
  {
    id: "pocketoption",
    name: "Pocket Option",
    domains: ["pocketoption.com", "po.trade"],
    defaultUrl: "https://pocketoption.com/en/cabinet/",
    category: "Charting"
  },
  {
    id: "olymptrade",
    name: "Olymp Trade",
    domains: ["olymptrade.com"],
    defaultUrl: "https://olymptrade.com/platform",
    category: "Charting"
  },
  {
    id: "iqoption",
    name: "IQ Option",
    domains: ["iqoption.com"],
    defaultUrl: "https://iqoption.com/traderoom",
    category: "Charting"
  },
  {
    id: "deriv",
    name: "Deriv",
    domains: ["deriv.com", "app.deriv.com"],
    defaultUrl: "https://app.deriv.com/",
    category: "Charting"
  },
  {
    id: "binance",
    name: "Binance",
    domains: ["binance.com", "binance.us"],
    defaultUrl: "https://www.binance.com/en/trade/BTC_USDT",
    category: "Crypto CEX"
  },
  {
    id: "bybit",
    name: "Bybit",
    domains: ["bybit.com"],
    defaultUrl: "https://www.bybit.com/trade/usdt/BTCUSDT",
    category: "Crypto CEX"
  },
  {
    id: "okx",
    name: "OKX",
    domains: ["okx.com"],
    defaultUrl: "https://www.okx.com/trade-spot/btc-usdt",
    category: "Crypto CEX"
  },
  {
    id: "coinbase",
    name: "Coinbase",
    domains: ["coinbase.com"],
    defaultUrl: "https://www.coinbase.com/advanced-trade/spot/BTC-USD",
    category: "Crypto CEX"
  },
  {
    id: "kraken",
    name: "Kraken",
    domains: ["kraken.com"],
    defaultUrl: "https://pro.kraken.com/app/trade/btc-usd",
    category: "Crypto CEX"
  },
  {
    id: "kucoin",
    name: "KuCoin",
    domains: ["kucoin.com"],
    defaultUrl: "https://www.kucoin.com/trade/BTC-USDT",
    category: "Crypto CEX"
  },
  {
    id: "bitget",
    name: "Bitget",
    domains: ["bitget.com"],
    defaultUrl: "https://www.bitget.com/spot/BTCUSDT",
    category: "Crypto CEX"
  },
  {
    id: "gateio",
    name: "Gate.io",
    domains: ["gate.io"],
    defaultUrl: "https://www.gate.io/trade/BTC_USDT",
    category: "Crypto CEX"
  },
  {
    id: "mexc",
    name: "MEXC",
    domains: ["mexc.com"],
    defaultUrl: "https://www.mexc.com/exchange/BTC_USDT",
    category: "Crypto CEX"
  },
  {
    id: "yahoo_finance",
    name: "Yahoo Finance",
    domains: ["finance.yahoo.com"],
    defaultUrl: "https://finance.yahoo.com/quote/AAPL/",
    category: "Equities & Macro"
  },
  {
    id: "investing",
    name: "Investing.com",
    domains: ["investing.com"],
    defaultUrl: "https://www.investing.com/charts/live-charts",
    category: "Charting"
  },
  {
    id: "dexscreener",
    name: "DEX Screener",
    domains: ["dexscreener.com"],
    defaultUrl: "https://dexscreener.com/",
    category: "DEX / On-Chain"
  },
  {
    id: "geckoterminal",
    name: "GeckoTerminal",
    domains: ["geckoterminal.com"],
    defaultUrl: "https://www.geckoterminal.com/",
    category: "DEX / On-Chain"
  },
  {
    id: "finviz",
    name: "Finviz",
    domains: ["finviz.com"],
    defaultUrl: "https://finviz.com/quote.ashx?t=AAPL",
    category: "Equities & Macro"
  },
  {
    id: "barchart",
    name: "Barchart",
    domains: ["barchart.com"],
    defaultUrl: "https://www.barchart.com/stocks/quotes/AAPL",
    category: "Equities & Macro"
  },
  {
    id: "zerodha",
    name: "Zerodha Kite",
    domains: ["kite.zerodha.com"],
    defaultUrl: "https://kite.zerodha.com/",
    category: "Equities & Macro"
  },
  {
    id: "groww",
    name: "Groww",
    domains: ["groww.in"],
    defaultUrl: "https://groww.in/stocks",
    category: "Equities & Macro"
  },
  {
    id: "upstox",
    name: "Upstox",
    domains: ["upstox.com"],
    defaultUrl: "https://pro.upstox.com/",
    category: "Equities & Macro"
  },
  {
    id: "robinhood",
    name: "Robinhood",
    domains: ["robinhood.com"],
    defaultUrl: "https://robinhood.com/",
    category: "Equities & Macro"
  },
  {
    id: "webull",
    name: "Webull",
    domains: ["webull.com"],
    defaultUrl: "https://app.webull.com/stocks",
    category: "Equities & Macro"
  },
  {
    id: "etoro",
    name: "eToro",
    domains: ["etoro.com"],
    defaultUrl: "https://www.etoro.com/discover/markets",
    category: "Equities & Macro"
  },
  {
    id: "polymarket",
    name: "Polymarket",
    domains: ["polymarket.com"],
    defaultUrl: "https://polymarket.com/",
    category: "Prediction"
  }
];

export const DEFAULT_ENABLED_PLATFORMS: TradingPlatformId[] = SUPPORTED_PLATFORMS.map(
  (p) => p.id
);

function extractHostname(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function detectPlatformFromUrl(url: string): PlatformInfo | null {
  const host = extractHostname(url);
  if (!host) return null;

  for (const platform of SUPPORTED_PLATFORMS) {
    for (const domain of platform.domains) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return platform;
      }
    }
  }
  return null;
}

export function isSupportedPlatformUrl(url: string): boolean {
  return detectPlatformFromUrl(url) !== null;
}

export function isPlatformEnabled(
  platformId: TradingPlatformId | undefined,
  enabledPlatforms?: string[]
): boolean {
  if (!platformId || platformId === "generic") return true;
  if (!Array.isArray(enabledPlatforms)) return true;
  return enabledPlatforms.includes(platformId);
}

export function isCustomDomainEnabled(
  url: string,
  customPlatformDomains?: string[]
): boolean {
  if (!Array.isArray(customPlatformDomains) || customPlatformDomains.length === 0) {
    return false;
  }
  const host = extractHostname(url);
  if (!host) return false;
  for (const item of customPlatformDomains) {
    const domain = normalizeCustomDomain(item);
    if (!domain) continue;
    if (host === domain || host.endsWith(`.${domain}`)) {
      return true;
    }
  }
  return false;
}

export function normalizeCustomDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    const host = parsed.hostname.replace(/^\.+|\.+$/g, "");
    if (!host || !host.includes(".") || /\s/.test(host)) return null;
    if (!/^[a-z0-9.-]+$/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

export function buildOriginPattern(domain: string): string {
  return `*://${domain}/*`;
}

export function formatGenericPlatformName(url: string): string {
  const host = extractHostname(url);
  if (!host) return "Chart";
  const stripped = host.replace(/^(?:www|app|trade|pro|web|m)\./i, "");
  return stripped || host;
}
