import type {
  Candle,
  CustomIndicatorConfig,
  DataQualityStatus,
  DataSourceKind,
  DirectionSignal,
  FeatureContribution,
  FeatureVector,
  ForecastResult,
  ModelWeights,
  PriceContextSummary,
  TimeframeMode,
  TradingStyle
} from "../types/market.ts";
import { evaluateIndicatorConsensus } from "./consensus.ts";
import { scaleFeatures } from "./features.ts";
import { predictKnnEuclidean } from "./knn.ts";
import { computeHistoricalSummary } from "./tradingProfile.ts";
import defaultWeights from "./weights.json" with { type: "json" };

export { scaleFeatures };

export interface PredictInput {
  symbol: string;
  exchange: string;
  interval: string;
  features: FeatureVector | null;
  candles?: readonly Candle[];
  silverCandles?: readonly Candle[] | null;
  enabledIndicators?: readonly string[];
  customIndicators?: readonly CustomIndicatorConfig[];
  consensusMajorityRatio?: number;
  candleCount: number;
  lastCandleTime: number | null;
  freshnessMs: number;
  dataSource: DataSourceKind;
  dataQuality: DataQualityStatus;
  abstainThreshold?: number;
  minMargin?: number;
  tradingStyle?: TradingStyle;
  timeframeMode?: TimeframeMode;
  horizonLabel?: string;
  liveChartPrice?: number | null;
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

function computePriceContext(candles?: readonly Candle[]): PriceContextSummary | null {
  if (!candles || candles.length === 0) return null;
  const finalized = candles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);
  if (finalized.length === 0) return null;

  const recent20 = finalized.slice(-20);
  let high20 = -Infinity;
  let low20 = Infinity;
  for (const c of recent20) {
    if (Number.isFinite(c.high) && c.high > high20) high20 = c.high;
    if (Number.isFinite(c.low) && c.low < low20) low20 = c.low;
  }
  const currentClose = finalized[finalized.length - 1]!.close;
  if (!Number.isFinite(high20) || !Number.isFinite(low20)) {
    high20 = currentClose;
    low20 = currentClose;
  }
  const span = high20 - low20;
  const rangePosition = span > 0 ? Math.max(0, Math.min(1, (currentClose - low20) / span)) : 0.5;
  const recentCloses = finalized.slice(-24).map((c) => c.close);

  return {
    currentClose,
    high20,
    low20,
    rangePosition,
    recentCloses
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
  const minMargin = input.minMargin ?? 0.06;
  const forecastId = `ap_${input.symbol}_${input.interval}_${now}`;

  const priceContext = computePriceContext(input.candles);
  const historicalSummary = computeHistoricalSummary(input.candles, input.interval);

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
      features: input.features,
      priceContext,
      tradingStyle: input.tradingStyle,
      timeframeMode: input.timeframeMode,
      horizonLabel: input.horizonLabel,
      liveChartPrice: input.liveChartPrice ?? null,
      historicalSummary,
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
  const consensus = input.candles
    ? evaluateIndicatorConsensus({
        candles: input.candles,
        silverCandles: input.silverCandles,
        symbol: input.symbol,
        enabledIndicators: input.enabledIndicators,
        customIndicators: input.customIndicators,
        consensusMajorityRatio: input.consensusMajorityRatio
      })
    : null;

  let probs = knn
    ? {
        up: 0.55 * linearProbs.up + 0.45 * knn.pUp,
        down: 0.55 * linearProbs.down + 0.45 * knn.pDown,
        flat: 0.55 * linearProbs.flat + 0.45 * knn.pFlat
      }
    : linearProbs;

  if (consensus && consensus.totalCount > 0) {
    const cUp = consensus.buyCount / consensus.totalCount;
    const cDown = consensus.sellCount / consensus.totalCount;
    const cFlat = consensus.neutralCount / consensus.totalCount;
    probs = knn
      ? {
          up: 0.35 * linearProbs.up + 0.30 * knn.pUp + 0.35 * cUp,
          down: 0.35 * linearProbs.down + 0.30 * knn.pDown + 0.35 * cDown,
          flat: 0.35 * linearProbs.flat + 0.30 * knn.pFlat + 0.35 * cFlat
        }
      : {
          up: 0.55 * linearProbs.up + 0.45 * cUp,
          down: 0.55 * linearProbs.down + 0.45 * cDown,
          flat: 0.55 * linearProbs.flat + 0.45 * cFlat
        };
  }

  let topProb = Math.max(probs.up, probs.down);
  const margin = Math.abs(probs.up - probs.down);

  let signal: DirectionSignal = "NEUTRAL";
  let abstained = false;
  let abstainReason: string | null = null;

  if (consensus && consensus.consensusSignal !== "NEUTRAL") {
    signal = consensus.consensusSignal;
    abstained = false;
    topProb = Math.max(
      topProb,
      signal === "UP" ? consensus.buyRatio : consensus.sellRatio
    );
  } else if (topProb < abstainThreshold || margin < minMargin) {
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
    features: input.features,
    modelBreakdown: {
      linear: linearProbs,
      knn: knn
        ? {
            up: knn.pUp,
            down: knn.pDown,
            flat: knn.pFlat,
            neighborCount: knn.neighborCount,
            meanDistance: knn.meanDistance,
            expectedReturn: knn.expectedReturn
          }
        : null
    },
    priceContext,
    indicatorConsensus: consensus,
    tradingStyle: input.tradingStyle,
    timeframeMode: input.timeframeMode,
    horizonLabel: input.horizonLabel,
    liveChartPrice: input.liveChartPrice ?? null,
    historicalSummary,
    generatedAt: now
  };
}
