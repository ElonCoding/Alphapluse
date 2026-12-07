import type { Candle, SilverCorrelationInfo } from "../types/market.ts";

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

export function macdFull(
  closes: readonly number[],
  fast = 12,
  slow = 26,
  signal = 9
): { macd: number; signal: number; histogram: number } | null {
  if (fast <= 0 || slow <= fast || signal <= 0 || closes.length < slow) return null;
  const emaFast = emaSeries(closes, fast);
  const emaSlow = emaSeries(closes, slow);
  const macdLine = emaFast.map((v, idx) => v - (emaSlow[idx] ?? v));
  const signalLine = emaSeries(macdLine, signal);
  const lastMacd = macdLine[macdLine.length - 1];
  const lastSignal = signalLine[signalLine.length - 1];
  if (lastMacd === undefined || lastSignal === undefined) return null;
  return {
    macd: lastMacd,
    signal: lastSignal,
    histogram: lastMacd - lastSignal
  };
}

export function bollingerBands(
  closes: readonly number[],
  period = 20,
  mult = 2
): { upper: number; middle: number; lower: number; percentB: number; zScore: number } | null {
  const middle = sma(closes, period);
  const sd = stdDev(closes, period);
  const last = closes[closes.length - 1];
  if (middle === null || sd === null || last === undefined) return null;
  const upper = middle + mult * sd;
  const lower = middle - mult * sd;
  const bandWidth = upper - lower;
  const percentB = bandWidth > 1e-12 ? (last - lower) / bandWidth : 0.5;
  const zScore = sd > 1e-12 ? (last - middle) / sd : 0;
  return { upper, middle, lower, percentB, zScore };
}

export function smaCrossover(
  closes: readonly number[],
  fastPeriod = 10,
  slowPeriod = 20
): { fast: number; slow: number; spreadPct: number } | null {
  if (fastPeriod <= 0 || slowPeriod <= fastPeriod) return null;
  const fast = sma(closes, fastPeriod);
  const slow = sma(closes, slowPeriod);
  if (fast === null || slow === null || slow <= 0) return null;
  return {
    fast,
    slow,
    spreadPct: (fast - slow) / slow
  };
}

export function stochastic(
  candles: readonly Candle[],
  kPeriod = 14,
  smoothK = 3,
  dPeriod = 3
): { k: number; d: number } | null {
  if (kPeriod <= 0 || smoothK <= 0 || dPeriod <= 0) return null;
  if (candles.length < kPeriod + smoothK + dPeriod - 2) return null;

  const rawK: number[] = [];
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      const c = candles[j]!;
      if (c.high > highest) highest = c.high;
      if (c.low < lowest) lowest = c.low;
    }
    const span = highest - lowest;
    const close = candles[i]!.close;
    rawK.push(span > 1e-12 ? ((close - lowest) / span) * 100 : 50);
  }

  const smoothedK: number[] = [];
  for (let i = smoothK - 1; i < rawK.length; i++) {
    let sum = 0;
    for (let j = i - smoothK + 1; j <= i; j++) {
      sum += rawK[j]!;
    }
    smoothedK.push(sum / smoothK);
  }

  if (smoothedK.length < dPeriod) return null;
  const k = smoothedK[smoothedK.length - 1]!;
  const d = sma(smoothedK, dPeriod);
  if (d === null) return null;
  return { k, d };
}

export function adx(
  candles: readonly Candle[],
  period = 14
): { adx: number; plusDI: number; minusDI: number } | null {
  if (period <= 1 || candles.length < period * 2) return null;

  const trs: number[] = [];
  const plusDMs: number[] = [];
  const minusDMs: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i]!;
    const prev = candles[i - 1]!;
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;
    const plusDM = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trs.push(tr);
    plusDMs.push(plusDM);
    minusDMs.push(minusDM);
  }

  if (trs.length < period) return null;

  let smoothTR = trs.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlusDM = plusDMs.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinusDM = minusDMs.slice(0, period).reduce((a, b) => a + b, 0);

  const dxList: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  const pushDX = () => {
    lastPlusDI = smoothTR > 1e-12 ? (smoothPlusDM / smoothTR) * 100 : 0;
    lastMinusDI = smoothTR > 1e-12 ? (smoothMinusDM / smoothTR) * 100 : 0;
    const sumDI = lastPlusDI + lastMinusDI;
    const dx = sumDI > 1e-12 ? (Math.abs(lastPlusDI - lastMinusDI) / sumDI) * 100 : 0;
    dxList.push(dx);
  };

  pushDX();

  for (let i = period; i < trs.length; i++) {
    smoothTR = smoothTR - smoothTR / period + trs[i]!;
    smoothPlusDM = smoothPlusDM - smoothPlusDM / period + plusDMs[i]!;
    smoothMinusDM = smoothMinusDM - smoothMinusDM / period + minusDMs[i]!;
    pushDX();
  }

  if (dxList.length < period) return null;
  let adxVal = dxList.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxList.length; i++) {
    adxVal = (adxVal * (period - 1) + dxList[i]!) / period;
  }

  return {
    adx: adxVal,
    plusDI: lastPlusDI,
    minusDI: lastMinusDI
  };
}

export function cci(candles: readonly Candle[], period = 20): number | null {
  if (period <= 0 || candles.length < period) return null;
  const slice = candles.slice(-period);
  const tps = slice.map((c) => (c.high + c.low + c.close) / 3);
  const meanTp = tps.reduce((a, b) => a + b, 0) / period;
  const meanDev = tps.reduce((acc, tp) => acc + Math.abs(tp - meanTp), 0) / period;
  if (meanDev <= 1e-12) return 0;
  const lastTp = tps[tps.length - 1]!;
  return (lastTp - meanTp) / (0.015 * meanDev);
}

export function williamsR(candles: readonly Candle[], period = 14): number | null {
  if (period <= 0 || candles.length < period) return null;
  const slice = candles.slice(-period);
  let highest = -Infinity;
  let lowest = Infinity;
  for (const c of slice) {
    if (c.high > highest) highest = c.high;
    if (c.low < lowest) lowest = c.low;
  }
  const span = highest - lowest;
  if (span <= 1e-12) return -50;
  const close = slice[slice.length - 1]!.close;
  return -100 * ((highest - close) / span);
}

export function mfi(candles: readonly Candle[], period = 14): number | null {
  if (period <= 0 || candles.length < period + 1) return null;
  const slice = candles.slice(-(period + 1));
  let posFlow = 0;
  let negFlow = 0;

  for (let i = 1; i < slice.length; i++) {
    const curr = slice[i]!;
    const prev = slice[i - 1]!;
    const tpCurr = (curr.high + curr.low + curr.close) / 3;
    const tpPrev = (prev.high + prev.low + prev.close) / 3;
    const vol = Number.isFinite(curr.volume) && curr.volume > 0 ? curr.volume : 1;
    const rawFlow = tpCurr * vol;
    if (tpCurr > tpPrev) posFlow += rawFlow;
    else if (tpCurr < tpPrev) negFlow += rawFlow;
  }

  if (posFlow === 0 && negFlow === 0) return 50;
  if (negFlow === 0) return 100;
  const ratio = posFlow / negFlow;
  return 100 - 100 / (1 + ratio);
}

export function obvTrend(
  candles: readonly Candle[],
  slopePeriod = 10
): { obv: number; emaSlope: number; bullish: boolean } | null {
  if (candles.length < Math.max(slopePeriod + 2, 12)) return null;
  const obvSeries: number[] = [0];
  let running = 0;
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i]!;
    const prev = candles[i - 1]!;
    const vol = Number.isFinite(curr.volume) && curr.volume > 0 ? curr.volume : 1;
    if (curr.close > prev.close) running += vol;
    else if (curr.close < prev.close) running -= vol;
    obvSeries.push(running);
  }
  const obvEma = emaSeries(obvSeries, slopePeriod);
  const lastObv = obvSeries[obvSeries.length - 1]!;
  const lastEma = obvEma[obvEma.length - 1]!;
  const prevEma = obvEma[Math.max(0, obvEma.length - 4)]!;
  const denom = Math.max(1, Math.abs(prevEma));
  const emaSlope = (lastEma - prevEma) / denom;
  return {
    obv: lastObv,
    emaSlope,
    bullish: lastObv > lastEma && emaSlope > 0
  };
}

export function vwap(
  candles: readonly Candle[],
  period = 20
): { vwap: number; deviationPct: number } | null {
  if (period <= 0 || candles.length < period) return null;
  const slice = candles.slice(-period);
  let pvSum = 0;
  let vSum = 0;
  for (const c of slice) {
    const tp = (c.high + c.low + c.close) / 3;
    const vol = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 1;
    pvSum += tp * vol;
    vSum += vol;
  }
  if (vSum <= 1e-12) return null;
  const vwapVal = pvSum / vSum;
  const lastClose = slice[slice.length - 1]!.close;
  return {
    vwap: vwapVal,
    deviationPct: vwapVal > 0 ? (lastClose - vwapVal) / vwapVal : 0
  };
}

export function supertrend(
  candles: readonly Candle[],
  period = 10,
  multiplier = 3
): { trend: 1 | -1; value: number } | null {
  if (period <= 0 || candles.length < period + 2) return null;

  const trs: number[] = [candles[0]!.high - candles[0]!.low];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i]!;
    const prev = candles[i - 1]!;
    trs.push(
      Math.max(
        curr.high - curr.low,
        Math.abs(curr.high - prev.close),
        Math.abs(curr.low - prev.close)
      )
    );
  }

  let finalUpper = 0;
  let finalLower = 0;
  let trend: 1 | -1 = 1;

  for (let i = period; i < candles.length; i++) {
    let trSum = 0;
    for (let j = i - period + 1; j <= i; j++) trSum += trs[j]!;
    const currAtr = trSum / period;

    const c = candles[i]!;
    const prevC = candles[i - 1]!;
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * currAtr;
    const basicLower = hl2 - multiplier * currAtr;

    if (i === period) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      trend = c.close >= hl2 ? 1 : -1;
      continue;
    }

    finalUpper = basicUpper < finalUpper || prevC.close > finalUpper ? basicUpper : finalUpper;
    finalLower = basicLower > finalLower || prevC.close < finalLower ? basicLower : finalLower;

    if (trend === 1 && c.close < finalLower) {
      trend = -1;
    } else if (trend === -1 && c.close > finalUpper) {
      trend = 1;
    }
  }

  return {
    trend,
    value: trend === 1 ? finalLower : finalUpper
  };
}

export function parabolicSar(
  candles: readonly Candle[],
  step = 0.02,
  maxStep = 0.2
): { sar: number; trend: 1 | -1 } | null {
  if (candles.length < 5) return null;
  let trend: 1 | -1 = candles[1]!.close >= candles[0]!.close ? 1 : -1;
  let sar = trend === 1 ? candles[0]!.low : candles[0]!.high;
  let ep = trend === 1 ? candles[1]!.high : candles[1]!.low;
  let af = step;

  for (let i = 2; i < candles.length; i++) {
    const c = candles[i]!;
    const prev = candles[i - 1]!;
    sar = sar + af * (ep - sar);

    if (trend === 1) {
      sar = Math.min(sar, prev.low, candles[i - 2]!.low);
      if (c.low < sar) {
        trend = -1;
        sar = ep;
        ep = c.low;
        af = step;
      } else {
        if (c.high > ep) {
          ep = c.high;
          af = Math.min(maxStep, af + step);
        }
      }
    } else {
      sar = Math.max(sar, prev.high, candles[i - 2]!.high);
      if (c.high > sar) {
        trend = 1;
        sar = ep;
        ep = c.high;
        af = step;
      } else {
        if (c.low < ep) {
          ep = c.low;
          af = Math.min(maxStep, af + step);
        }
      }
    }
  }

  return { sar, trend };
}

export function ichimoku(
  candles: readonly Candle[],
  tenkanPeriod = 9,
  kijunPeriod = 26
): { tenkan: number; kijun: number; spanA: number; spanB: number } | null {
  if (candles.length < kijunPeriod) return null;

  const midRange = (period: number): number => {
    const slice = candles.slice(-period);
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of slice) {
      if (c.high > hi) hi = c.high;
      if (c.low < lo) lo = c.low;
    }
    return (hi + lo) / 2;
  };

  const tenkan = midRange(tenkanPeriod);
  const kijun = midRange(kijunPeriod);
  const spanA = (tenkan + kijun) / 2;
  const spanB = midRange(Math.min(candles.length, 52));
  return { tenkan, kijun, spanA, spanB };
}

export function roc(closes: readonly number[], period = 12): number | null {
  if (period <= 0 || closes.length <= period) return null;
  const curr = closes[closes.length - 1]!;
  const prev = closes[closes.length - 1 - period]!;
  if (!Number.isFinite(curr) || !Number.isFinite(prev) || prev <= 0) return null;
  return ((curr - prev) / prev) * 100;
}

export function cmf(candles: readonly Candle[], period = 20): number | null {
  if (period <= 0 || candles.length < period) return null;
  const slice = candles.slice(-period);
  let mfvSum = 0;
  let volSum = 0;
  for (const c of slice) {
    const span = c.high - c.low;
    const mfm = span > 1e-12 ? ((c.close - c.low) - (c.high - c.close)) / span : 0;
    const vol = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 1;
    mfvSum += mfm * vol;
    volSum += vol;
  }
  if (volSum <= 1e-12) return 0;
  return mfvSum / volSum;
}

export function silverCorrelation(
  assetCandles: readonly Candle[],
  silverCandles: readonly Candle[],
  lookback = 24
): SilverCorrelationInfo | null {
  const assetFinal = assetCandles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);
  const silverFinal = silverCandles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);

  if (assetFinal.length < 12 || silverFinal.length < 12) return null;

  // Build return series
  const assetRets: Array<{ t: number; r: number }> = [];
  for (let i = 1; i < assetFinal.length; i++) {
    assetRets.push({
      t: assetFinal[i]!.openTime,
      r: safeLogReturn(assetFinal[i]!.close, assetFinal[i - 1]!.close)
    });
  }

  const silverRets: Array<{ t: number; r: number }> = [];
  for (let i = 1; i < silverFinal.length; i++) {
    silverRets.push({
      t: silverFinal[i]!.openTime,
      r: safeLogReturn(silverFinal[i]!.close, silverFinal[i - 1]!.close)
    });
  }

  // Try timestamp-aligned pairs first
  const silverByTime = new Map<number, number>();
  for (const s of silverRets) silverByTime.set(s.t, s.r);

  let pairsA: number[] = [];
  let pairsS: number[] = [];
  for (const a of assetRets) {
    const sRet = silverByTime.get(a.t);
    if (sRet !== undefined) {
      pairsA.push(a.r);
      pairsS.push(sRet);
    }
  }

  // Fallback to trailing return-sequence alignment (e.g. 24/7 crypto vs COMEX hours)
  if (pairsA.length < 10) {
    const len = Math.min(lookback, assetRets.length, silverRets.length);
    pairsA = assetRets.slice(-len).map((x) => x.r);
    pairsS = silverRets.slice(-len).map((x) => x.r);
  } else if (pairsA.length > lookback) {
    pairsA = pairsA.slice(-lookback);
    pairsS = pairsS.slice(-lookback);
  }

  const n = pairsA.length;
  if (n < 8) return null;

  const meanA = pairsA.reduce((acc, v) => acc + v, 0) / n;
  const meanS = pairsS.reduce((acc, v) => acc + v, 0) / n;

  let cov = 0;
  let varA = 0;
  let varS = 0;
  for (let i = 0; i < n; i++) {
    const da = pairsA[i]! - meanA;
    const ds = pairsS[i]! - meanS;
    cov += da * ds;
    varA += da * da;
    varS += ds * ds;
  }

  const denom = Math.sqrt(varA * varS);
  const correlation = denom > 1e-12 ? Math.max(-1, Math.min(1, cov / denom)) : 0;

  // Recent 3-bar Silver return
  const sLen = silverFinal.length;
  const silverReturn = safeLogReturn(
    silverFinal[sLen - 1]!.close,
    silverFinal[Math.max(0, sLen - 4)]!.close
  );

  let alignment: "same" | "inverse" | "neutral" = "neutral";
  if (correlation >= 0.3) alignment = "same";
  else if (correlation <= -0.3) alignment = "inverse";

  let vote: "BUY" | "SELL" | "NEUTRAL" = "NEUTRAL";
  if (alignment === "same") {
    if (silverReturn > 0.0005) vote = "BUY";
    else if (silverReturn < -0.0005) vote = "SELL";
  } else if (alignment === "inverse") {
    if (silverReturn > 0.0005) vote = "SELL";
    else if (silverReturn < -0.0005) vote = "BUY";
  }

  return {
    correlation,
    alignment,
    silverReturn,
    vote
  };
}
