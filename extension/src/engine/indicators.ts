import type { Candle } from "../types/market.ts";

export function safeLogReturn(curr: number, prev: number): number {
  if (!Number.isFinite(curr) || !Number.isFinite(prev) || curr <= 0 || prev <= 0) {
    return 0;
  }
  return Math.log(curr / prev);
}

export function sma(values: readonly number[], period: number): number | null {
  if (period <= 0 || values.length < period) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const v = values[i];
    if (v === undefined || !Number.isFinite(v)) return null;
    sum += v;
  }
  return sum / period;
}

export function stdDev(values: readonly number[], period: number): number | null {
  const mean = sma(values, period);
  if (mean === null) return null;
  let sqSum = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const diff = (values[i] ?? 0) - mean;
    sqSum += diff * diff;
  }
  return Math.sqrt(sqSum / period);
}

export function emaSeries(values: readonly number[], period: number): number[] {
  if (period <= 0 || values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  out.push(prev);
  for (let i = 1; i < values.length; i++) {
    const curr = values[i] ?? prev;
    prev = curr * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function rsi(closes: readonly number[], period = 14): number | null {
  if (period <= 0 || closes.length < period + 1) return null;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = (closes[i] ?? 0) - (closes[i - 1] ?? 0);
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = (closes[i] ?? 0) - (closes[i - 1] ?? 0);
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function macdHistogram(closes: readonly number[]): number | null {
  if (closes.length < 26) return null;
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const macdLine = ema12.map((v, idx) => v - (ema26[idx] ?? v));
  const signalLine = emaSeries(macdLine, 9);
  const lastMacd = macdLine[macdLine.length - 1];
  const lastSignal = signalLine[signalLine.length - 1];
  if (lastMacd === undefined || lastSignal === undefined) return null;
  return lastMacd - lastSignal;
}

export function atr(candles: readonly Candle[], period = 14): number | null {
  if (period <= 0 || candles.length < period + 1) return null;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    if (!curr || !prev) continue;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trs.push(tr);
  }
  return sma(trs, period);
}

export function realizedVolatility(closes: readonly number[], period = 12): number | null {
  if (period <= 1 || closes.length < period + 1) return null;
  const returns: number[] = [];
  for (let i = closes.length - period; i < closes.length; i++) {
    returns.push(safeLogReturn(closes[i] ?? 0, closes[i - 1] ?? 0));
  }
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / returns.length;
  return Math.sqrt(variance);
}

export function volumeZScore(volumes: readonly number[], period = 20): number {
  const mean = sma(volumes, period);
  const sd = stdDev(volumes, period);
  const last = volumes[volumes.length - 1];
  if (mean === null || sd === null || last === undefined || sd <= 1e-12) return 0;
  return (last - mean) / sd;
}
