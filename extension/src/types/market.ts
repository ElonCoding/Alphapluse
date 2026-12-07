export type DirectionSignal = "UP" | "DOWN" | "NEUTRAL";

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
  generatedAt: number;
}

export interface ExtensionSettings {
  overlayEnabled: boolean;
  abstainThreshold: number; // 0.45 .. 0.80
  refreshIntervalSec: number; // 10 .. 120
  preferPublicFeed: boolean;
  overlayPosition: { x: number; y: number } | null;
  showTechnicalDetails?: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  overlayEnabled: true,
  abstainThreshold: 0.52,
  refreshIntervalSec: 15,
  preferPublicFeed: true,
  overlayPosition: null,
  showTechnicalDetails: false
};
