import type {
  DataQualityStatus,
  DataSourceKind,
  DirectionSignal,
  FeatureContribution,
  FeatureVector,
  ForecastResult,
  ModelWeights
} from "../types/market.ts";
import defaultWeights from "./weights.json" with { type: "json" };

export interface PredictInput {
  symbol: string;
  exchange: string;
  interval: string;
  features: FeatureVector | null;
  candleCount: number;
  lastCandleTime: number | null;
  freshnessMs: number;
  dataSource: DataSourceKind;
  dataQuality: DataQualityStatus;
  abstainThreshold?: number;
  weights?: ModelWeights;
  now?: number;
}

const FEATURE_LABELS: Record<keyof FeatureVector, string> = {
  logReturn1: "1-bar momentum",
  logReturn3: "3-bar momentum",
  logReturn6: "6-bar momentum",
  emaFastSlowSpread: "EMA 9/21 trend",
  rsi14: "RSI (14)",
  macdHistogram: "MACD histogram",
  atrNormalized: "ATR volatility",
  bollingerZ: "Bollinger Z-score",
  realizedVol12: "Realized vol (12)",
  volumeZ20: "Volume Z-score"
};

export function scaleFeatures(f: FeatureVector): Record<keyof FeatureVector, number> {
  return {
    logReturn1: f.logReturn1 * 100,
    logReturn3: f.logReturn3 * 100,
    logReturn6: f.logReturn6 * 100,
    emaFastSlowSpread: f.emaFastSlowSpread * 100,
    rsi14: (f.rsi14 - 50) / 25,
    macdHistogram: f.macdHistogram * 100,
    atrNormalized: f.atrNormalized * 100,
    bollingerZ: f.bollingerZ,
    realizedVol12: f.realizedVol12 * 100,
    volumeZ20: f.volumeZ20
  };
}

function softmax3(zUp: number, zDown: number, zFlat = 0): { up: number; down: number; flat: number } {
  const maxZ = Math.max(zUp, zDown, zFlat);
  const eUp = Math.exp(zUp - maxZ);
  const eDown = Math.exp(zDown - maxZ);
  const eFlat = Math.exp(zFlat - maxZ);
  const sum = eUp + eDown + eFlat;
  return {
    up: eUp / sum,
    down: eDown / sum,
    flat: eFlat / sum
  };
}

export function classifyRegime(f: FeatureVector): string {
  const highVol = f.realizedVol12 > 0.012 || f.atrNormalized > 0.018;
  const strongTrend = Math.abs(f.emaFastSlowSpread) > 0.0025;
  if (strongTrend && f.emaFastSlowSpread > 0) {
    return highVol ? "high_vol_uptrend" : "steady_uptrend";
  }
  if (strongTrend && f.emaFastSlowSpread < 0) {
    return highVol ? "high_vol_downtrend" : "steady_downtrend";
  }
  return highVol ? "high_vol_chop" : "low_vol_range";
}

export function predictDirection(input: PredictInput): ForecastResult {
  const now = input.now ?? Date.now();
  const weights: ModelWeights = input.weights ?? (defaultWeights as ModelWeights);
  const abstainThreshold = input.abstainThreshold ?? weights.defaultAbstainThreshold;
  const forecastId = `ap_${input.symbol}_${input.interval}_${now}`;

  if (
    input.features === null ||
    input.dataQuality === "insufficient" ||
    input.dataQuality === "stale"
  ) {
    const reason =
      input.dataQuality === "stale"
        ? "Market data is stale; forecast suppressed."
        : "Insufficient finalized candles to compute features.";
    return {
      forecastId,
      symbol: input.symbol,
      exchange: input.exchange,
      interval: input.interval,
      signal: "NEUTRAL",
      confidence: 0,
      probabilities: { up: 0.33, down: 0.33, flat: 0.34 },
      expectedReturn: 0,
      volatilityEstimate: 0,
      regime: "unknown",
      abstained: true,
      abstainReason: reason,
      dataSource: input.dataSource,
      dataQuality: input.dataQuality,
      candleCount: input.candleCount,
      lastCandleTime: input.lastCandleTime,
      freshnessMs: input.freshnessMs,
      modelName: weights.modelName,
      modelVersion: weights.modelVersion,
      contributions: [],
      generatedAt: now
    };
  }

  const scaled = scaleFeatures(input.features);
  let zUp = weights.biasUp;
  let zDown = weights.biasDown;

  const rawContribs: Array<{ key: keyof FeatureVector; net: number; rawVal: number }> = [];
  for (const key of Object.keys(scaled) as Array<keyof FeatureVector>) {
    const x = scaled[key];
    const wUp = weights.weightsUp[key] ?? 0;
    const wDown = weights.weightsDown[key] ?? 0;
    zUp += wUp * x;
    zDown += wDown * x;
    rawContribs.push({
      key,
      net: (wUp - wDown) * x,
      rawVal: input.features[key]
    });
  }

  const probs = softmax3(zUp, zDown, 0);
  const topProb = Math.max(probs.up, probs.down);
  const margin = Math.abs(probs.up - probs.down);

  let signal: DirectionSignal = "NEUTRAL";
  let abstained = false;
  let abstainReason: string | null = null;

  if (topProb < abstainThreshold || margin < 0.06) {
    abstained = true;
    abstainReason = `Low directional edge (max P=${(topProb * 100).toFixed(1)}%, threshold=${(abstainThreshold * 100).toFixed(0)}%).`;
  } else {
    signal = probs.up > probs.down ? "UP" : "DOWN";
  }

  const contributions: FeatureContribution[] = rawContribs
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
    .slice(0, 3)
    .map((c) => ({
      feature: c.key,
      label: FEATURE_LABELS[c.key],
      impact: c.net > 0.02 ? "bullish" : c.net < -0.02 ? "bearish" : "neutral",
      value: c.rawVal
    }));

  const vol = Math.max(input.features.realizedVol12, input.features.atrNormalized * 0.5);
  const expectedReturn = (probs.up - probs.down) * vol * 1.5;

  return {
    forecastId,
    symbol: input.symbol,
    exchange: input.exchange,
    interval: input.interval,
    signal,
    confidence: abstained ? 0 : topProb,
    probabilities: probs,
    expectedReturn,
    volatilityEstimate: vol,
    regime: classifyRegime(input.features),
    abstained,
    abstainReason,
    dataSource: input.dataSource,
    dataQuality: input.dataQuality,
    candleCount: input.candleCount,
    lastCandleTime: input.lastCandleTime,
    freshnessMs: input.freshnessMs,
    modelName: weights.modelName,
    modelVersion: weights.modelVersion,
    contributions,
    generatedAt: now
  };
}
