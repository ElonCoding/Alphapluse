import type { Candle, FeatureVector } from "../types/market.ts";
import {
  atr,
  emaSeries,
  macdHistogram,
  realizedVolatility,
  rsi,
  safeLogReturn,
  sma,
  stdDev,
  volumeZScore
} from "./indicators.ts";

export const MIN_FINALIZED_CANDLES = 30;

/**
 * Extracts a deterministic, leakage-safe feature vector from finalized candles.
 * Only candles with `isFinal === true` are used so intrabar revisions cannot
 * cause train/serve skew.
 */
export function extractFeatures(candles: readonly Candle[]): FeatureVector | null {
  const finalized = candles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);

  if (finalized.length < MIN_FINALIZED_CANDLES) {
    return null;
  }

  const closes = finalized.map((c) => c.close);
  const volumes = finalized.map((c) => c.volume);
  const n = closes.length;
  const lastClose = closes[n - 1]!;

  const ema9 = emaSeries(closes, 9);
  const ema21 = emaSeries(closes, 21);
  const lastEma9 = ema9[n - 1] ?? lastClose;
  const lastEma21 = ema21[n - 1] ?? lastClose;

  const rsiVal = rsi(closes, 14);
  const macdVal = macdHistogram(closes);
  const atrVal = atr(finalized, 14);
  const sma20 = sma(closes, 20);
  const sd20 = stdDev(closes, 20);
  const rvol12 = realizedVolatility(closes, 12);

  if (
    rsiVal === null ||
    macdVal === null ||
    atrVal === null ||
    sma20 === null ||
    sd20 === null ||
    rvol12 === null
  ) {
    return null;
  }

  const bollingerZ = sd20 > 1e-12 ? (lastClose - sma20) / sd20 : 0;

  return {
    logReturn1: safeLogReturn(lastClose, closes[n - 2]!),
    logReturn3: safeLogReturn(lastClose, closes[n - 4]!),
    logReturn6: safeLogReturn(lastClose, closes[n - 7]!),
    emaFastSlowSpread: lastEma21 > 0 ? (lastEma9 - lastEma21) / lastEma21 : 0,
    rsi14: rsiVal,
    macdHistogram: lastClose > 0 ? macdVal / lastClose : 0,
    atrNormalized: lastClose > 0 ? atrVal / lastClose : 0,
    bollingerZ,
    realizedVol12: rvol12,
    volumeZ20: volumeZScore(volumes, 20)
  };
}

/**
 * Scales a FeatureVector into comparable standardized units for both
 * linear softmax scoring and Euclidean kNN distance calculations.
 */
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
