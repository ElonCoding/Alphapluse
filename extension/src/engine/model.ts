import type {
  Candle,
  DataQualityStatus,
  DataSourceKind,
  DirectionSignal,
  FeatureContribution,
  FeatureVector,
  ForecastResult,
  ModelWeights
} from "../types/market.ts";
import { scaleFeatures } from "./features.ts";
import { predictKnnEuclidean } from "./knn.ts";
import defaultWeights from "./weights.json" with { type: "json" };

export { scaleFeatures };

export interface PredictInput {
  symbol: string;
  exchange: string;
  interval: string;
  features: FeatureVector | null;
  candles?: readonly Candle[];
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
        : input.dataSource === "dom_fallback"
        ? `Collecting live DOM prices (${input.candleCount}/30 bars; public feed unavailable).`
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

  const linearProbs = softmax3(zUp, zDown, 0);
  const knn = input.candles ? predictKnnEuclidean(input.candles, input.features) : null;

  const probs = knn
    ? {
        up: 0.55 * linearProbs.up + 0.45 * knn.pUp,
        down: 0.55 * linearProbs.down + 0.45 * knn.pDown,
        flat: 0.55 * linearProbs.flat + 0.45 * knn.pFlat
      }
    : linearProbs;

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

  const baseContributions: FeatureContribution[] = rawContribs
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
    .slice(0, knn ? 2 : 3)
    .map((c) => ({
      feature: c.key,
      label: FEATURE_LABELS[c.key],
      impact: c.net > 0.02 ? "bullish" : c.net < -0.02 ? "bearish" : "neutral",
      value: c.rawVal
    }));

  const contributions: FeatureContribution[] = knn
    ? [
        ...baseContributions,
        {
          feature: "knnEuclidean",
          label: `kNN Euclidean (k=${knn.neighborCount})`,
          impact:
            knn.pUp - knn.pDown > 0.08
              ? "bullish"
              : knn.pDown - knn.pUp > 0.08
              ? "bearish"
              : "neutral",
          value: knn.pUp - knn.pDown
        }
      ]
    : baseContributions;

  const vol = Math.max(input.features.realizedVol12, input.features.atrNormalized * 0.5);
  const expectedReturn = knn
    ? 0.55 * ((linearProbs.up - linearProbs.down) * vol * 1.5) + 0.45 * knn.expectedReturn
    : (probs.up - probs.down) * vol * 1.5;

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
    modelName: knn ? `${weights.modelName}+knn` : weights.modelName,
    modelVersion: weights.modelVersion,
    contributions,
    generatedAt: now
  };
}
