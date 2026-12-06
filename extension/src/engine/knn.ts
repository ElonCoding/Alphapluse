import type { Candle, FeatureVector } from "../types/market.ts";
import { MIN_FINALIZED_CANDLES, extractFeatures, scaleFeatures } from "./features.ts";
import { safeLogReturn } from "./indicators.ts";

export interface KnnConfig {
  k?: number;
  horizon?: number;
  maxHistoryBars?: number;
  minNeighbors?: number;
}

export interface KnnForecast {
  pUp: number;
  pDown: number;
  pFlat: number;
  expectedReturn: number;
  neighborCount: number;
  meanDistance: number;
}

const DEFAULT_K = 8;
const DEFAULT_HORIZON = 1;
const DEFAULT_MAX_HISTORY_BARS = 180;
const DEFAULT_MIN_NEIGHBORS = 5;

function euclideanDistance(
  a: Record<keyof FeatureVector, number>,
  b: Record<keyof FeatureVector, number>
): number {
  let sumSq = 0;
  for (const key of Object.keys(a) as Array<keyof FeatureVector>) {
    const diff = (a[key] ?? 0) - (b[key] ?? 0);
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq);
}

/**
 * AlphaPulse client-side k-Nearest Neighbors (Euclidean distance) directional
 * forecaster with strict finalized-candle and point-in-time cutoff enforcement.
 */
export function predictKnnEuclidean(
  candles: readonly Candle[],
  currentFeatures: FeatureVector,
  config: KnnConfig = {}
): KnnForecast | null {
  const k = Math.max(1, config.k ?? DEFAULT_K);
  const horizon = Math.max(1, config.horizon ?? DEFAULT_HORIZON);
  const maxHistoryBars = Math.max(40, config.maxHistoryBars ?? DEFAULT_MAX_HISTORY_BARS);
  const minNeighbors = Math.max(1, config.minNeighbors ?? DEFAULT_MIN_NEIGHBORS);

  const finalized = candles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);

  const n = finalized.length;
  if (n < MIN_FINALIZED_CANDLES + horizon + minNeighbors) {
    return null;
  }

  const currentScaled = scaleFeatures(currentFeatures);
  const flatBand = Math.max(0.0005, currentFeatures.atrNormalized * 0.25);

  const startIdx = Math.max(MIN_FINALIZED_CANDLES - 1, n - 1 - horizon - maxHistoryBars);
  const endIdx = n - 1 - horizon;

  const neighbors: Array<{ distance: number; futureReturn: number }> = [];

  for (let idx = startIdx; idx <= endIdx; idx++) {
    const histFeatures = extractFeatures(finalized.slice(0, idx + 1));
    if (!histFeatures) continue;

    const futureReturn = safeLogReturn(
      finalized[idx + horizon]!.close,
      finalized[idx]!.close
    );
    if (!Number.isFinite(futureReturn)) continue;

    const distance = euclideanDistance(currentScaled, scaleFeatures(histFeatures));
    if (Number.isFinite(distance)) {
      neighbors.push({ distance, futureReturn });
    }
  }

  if (neighbors.length < minNeighbors) {
    return null;
  }

  neighbors.sort((a, b) => a.distance - b.distance);
  const top = neighbors.slice(0, Math.min(k, neighbors.length));

  let weightSum = 0;
  let upWeight = 0;
  let downWeight = 0;
  let flatWeight = 0;
  let weightedRet = 0;
  let distSum = 0;

  for (const nb of top) {
    const w = 1 / (nb.distance + 1e-4);
    weightSum += w;
    weightedRet += w * nb.futureReturn;
    distSum += nb.distance;

    if (nb.futureReturn > flatBand) {
      upWeight += w;
    } else if (nb.futureReturn < -flatBand) {
      downWeight += w;
    } else {
      flatWeight += w;
    }
  }

  if (weightSum <= 0) {
    return null;
  }

  return {
    pUp: upWeight / weightSum,
    pDown: downWeight / weightSum,
    pFlat: flatWeight / weightSum,
    expectedReturn: weightedRet / weightSum,
    neighborCount: top.length,
    meanDistance: distSum / top.length
  };
}
