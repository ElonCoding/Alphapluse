import { DEFAULT_ENABLED_PLATFORMS, type TradingPlatformId } from "../engine/platforms.ts";

export type DirectionSignal = "UP" | "DOWN" | "NEUTRAL";

export type TradingStyle = "scalping" | "intraday" | "swing" | "position" | "custom";

export type TimeframeMode = "chart_sync" | "locked";

export interface TradingProfilePreset {
  style: TradingStyle;
  label: string;
  shortTag: string;
  description: string;
  recommendedTimeframes: string[];
  defaultTimeframe: string;
  abstainThreshold: number;
  consensusMajorityRatio: number;
  minMargin: number;
  horizonLabel: string;
  riskNote: string;
}

export interface HistoricalBarSummary {
  openTime: number;
  closeTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HistoricalSummary {
  barsLoaded: number;
  interval: string;
  periodHigh: number;
  periodLow: number;
  periodChangePct: number;
  oldestBarTime: number | null;
  newestBarTime: number | null;
  recentBars: HistoricalBarSummary[];
}

export interface RecordedReading {
  id: string;
  recordedAt: number;
  symbol: string;
  exchange: string;
  interval: string;
  tradingStyle: TradingStyle;
  price: number | null;
  signal: DirectionSignal;
  confidence: number;
  abstained: boolean;
  consensusBuy: number;
  consensusSell: number;
  consensusTotal: number;
  regime: string;
  dataSource: DataSourceKind;
}

export type DataQualityStatus = "healthy" | "degraded" | "stale" | "insufficient";

export type DataSourceKind = "binance_public" | "yahoo_public" | "dom_fallback" | "synthetic_demo";

export interface Candle {
  openTime: number; // UTC ms
  closeTime: number; // UTC ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isFinal: boolean;
}

export interface ChartContext {
  symbol: string;        // Normalized symbol, e.g. "BTCUSDT"
  rawSymbol: string;     // Raw header/DOM symbol, e.g. "BTCUSDT" or "AAPL"
  exchange: string;      // e.g. "BINANCE", "NASDAQ", "UNKNOWN"
  interval: string;      // Normalized interval, e.g. "5m", "15m", "1h", "4h", "1d"
  lastPrice: number | null;
  ohlcvFromDom: Partial<Pick<Candle, "open" | "high" | "low" | "close" | "volume">> | null;
  detectedAt: number;    // UTC ms
  sourceUrl: string;
  platformId?: TradingPlatformId;
  platformName?: string;
}

export interface FeatureVector {
  logReturn1: number;
  logReturn3: number;
  logReturn6: number;
  emaFastSlowSpread: number;
  rsi14: number;           // 0..100
  macdHistogram: number;
  atrNormalized: number;   // ATR / close
  bollingerZ: number;      // (close - sma20) / std20
  realizedVol12: number;
  volumeZ20: number;
}

export interface ModelWeights {
  modelName: string;
  modelVersion: string;
  featureVersion: string;
  biasUp: number;
  biasDown: number;
  weightsUp: Record<keyof FeatureVector, number>;
  weightsDown: Record<keyof FeatureVector, number>;
  defaultAbstainThreshold: number;
}

export interface FeatureContribution {
  feature: string;
  label: string;
  impact: "bullish" | "bearish" | "neutral";
  value: number;
}

export interface ModelBreakdown {
  linear: {
    up: number;
    down: number;
    flat: number;
  };
  knn: {
    up: number;
    down: number;
    flat: number;
    neighborCount: number;
    meanDistance: number;
    expectedReturn: number;
  } | null;
}

export interface PriceContextSummary {
  currentClose: number;
  high20: number;
  low20: number;
  rangePosition: number; // 0..1 within 20-bar high/low
  recentCloses: number[]; // up to last 24 finalized closes
}

export type IndicatorVote = "BUY" | "SELL" | "NEUTRAL";

export type IndicatorCategory =
  | "Momentum"
  | "Trend"
  | "Volatility"
  | "Volume"
  | "Cross-Asset"
  | "Custom";

export type CustomIndicatorType =
  | "ema_cross"
  | "sma_cross"
  | "rsi"
  | "cci"
  | "williams_r"
  | "roc"
  | "bollinger"
  | "stochastic";

export interface CustomIndicatorConfig {
  id: string;
  name: string;
  type: CustomIndicatorType;
  period: number;
  slowPeriod?: number;
  enabled: boolean;
}

export interface IndicatorSignalItem {
  id: string;
  name: string;
  category: IndicatorCategory;
  vote: IndicatorVote;
  valueText: string;
  reason: string;
}

export interface SilverCorrelationInfo {
  correlation: number;
  alignment: "same" | "inverse" | "neutral";
  silverReturn: number;
  vote: IndicatorVote;
}

export interface IndicatorConsensus {
  buyCount: number;
  sellCount: number;
  neutralCount: number;
  totalCount: number;
  consensusSignal: DirectionSignal;
  buyRatio: number;
  sellRatio: number;
  agreementPct: number;
  silverCorrelation: SilverCorrelationInfo | null;
  indicators: IndicatorSignalItem[];
}

export interface ForecastResult {
  forecastId: string;
  symbol: string;
  exchange: string;
  interval: string;
  signal: DirectionSignal;
  confidence: number; // max(pUp, pDown) or 0 when abstained
  probabilities: {
    up: number;
    down: number;
    flat: number;
  };
  expectedReturn: number;
  volatilityEstimate: number;
  regime: string;
  abstained: boolean;
  abstainReason: string | null;
  dataSource: DataSourceKind;
  dataQuality: DataQualityStatus;
  candleCount: number;
  lastCandleTime: number | null;
  freshnessMs: number;
  modelName: string;
  modelVersion: string;
  contributions: FeatureContribution[];
  features?: FeatureVector | null;
  modelBreakdown?: ModelBreakdown;
  priceContext?: PriceContextSummary | null;
  indicatorConsensus?: IndicatorConsensus | null;
  tradingStyle?: TradingStyle;
  timeframeMode?: TimeframeMode;
  horizonLabel?: string;
  liveChartPrice?: number | null;
  historicalSummary?: HistoricalSummary | null;
  platformId?: TradingPlatformId;
  platformName?: string;
  generatedAt: number;
}

export const DEFAULT_ENABLED_INDICATORS: string[] = [
  "rsi14",
  "macd",
  "ema9_21",
  "sma10_20",
  "bollinger",
  "stochastic",
  "adx14",
  "cci20",
  "williamsR14",
  "mfi14",
  "obv",
  "vwap20",
  "supertrend",
  "ichimoku",
  "silverCorr"
];

export interface ExtensionSettings {
  overlayEnabled: boolean;
  abstainThreshold: number; // 0.45 .. 0.80
  refreshIntervalSec: number; // 10 .. 120
  preferPublicFeed: boolean;
  overlayPosition: { x: number; y: number } | null;
  showTechnicalDetails?: boolean;
  enabledIndicators?: string[];
  customIndicators?: CustomIndicatorConfig[];
  consensusMajorityRatio?: number; // 0.50 .. 0.85
  tradingStyle?: TradingStyle;
  preferredTimeframe?: string;
  timeframeMode?: TimeframeMode;
  tradingProfileConfirmed?: boolean;
  enabledPlatforms?: string[];
  customPlatformDomains?: string[];
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  overlayEnabled: true,
  abstainThreshold: 0.52,
  refreshIntervalSec: 15,
  preferPublicFeed: true,
  overlayPosition: null,
  showTechnicalDetails: false,
  enabledIndicators: [...DEFAULT_ENABLED_INDICATORS],
  customIndicators: [],
  consensusMajorityRatio: 0.5,
  tradingStyle: "intraday",
  preferredTimeframe: "15m",
  timeframeMode: "chart_sync",
  tradingProfileConfirmed: false,
  enabledPlatforms: [...DEFAULT_ENABLED_PLATFORMS],
  customPlatformDomains: []
};
