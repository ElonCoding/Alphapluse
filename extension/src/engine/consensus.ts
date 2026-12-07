import {
  DEFAULT_ENABLED_INDICATORS,
  type Candle,
  type CustomIndicatorConfig,
  type DirectionSignal,
  type IndicatorCategory,
  type IndicatorConsensus,
  type IndicatorSignalItem,
  type IndicatorVote,
  type SilverCorrelationInfo
} from "../types/market.ts";
import { MIN_FINALIZED_CANDLES } from "./features.ts";
import {
  adx,
  bollingerBands,
  cci,
  cmf,
  emaSeries,
  ichimoku,
  macdFull,
  mfi,
  obvTrend,
  parabolicSar,
  roc,
  rsi,
  safeLogReturn,
  silverCorrelation,
  smaCrossover,
  stochastic,
  supertrend,
  vwap,
  williamsR
} from "./indicators.ts";

export interface BuiltinIndicatorDef {
  id: string;
  name: string;
  category: IndicatorCategory;
  description: string;
  defaultEnabled: boolean;
}

export const BUILTIN_INDICATOR_DEFS: readonly BuiltinIndicatorDef[] = [
  {
    id: "rsi14",
    name: "RSI (14)",
    category: "Momentum",
    description: "Relative Strength Index: >55 bullish / <30 oversold bounce, <45 bearish / >70 overbought",
    defaultEnabled: true
  },
  {
    id: "macd",
    name: "MACD (12, 26, 9)",
    category: "Momentum",
    description: "Moving Average Convergence Divergence line & histogram crossover",
    defaultEnabled: true
  },
  {
    id: "ema9_21",
    name: "EMA Cross (9 / 21)",
    category: "Trend",
    description: "Fast 9-bar EMA vs Slow 21-bar EMA trend direction",
    defaultEnabled: true
  },
  {
    id: "sma10_20",
    name: "SMA Cross (10 / 20)",
    category: "Trend",
    description: "Short-term 10-bar SMA vs 20-bar SMA crossover",
    defaultEnabled: true
  },
  {
    id: "bollinger",
    name: "Bollinger Bands (20, 2)",
    category: "Volatility",
    description: "Upper/lower band position (%B) for trend continuation or mean reversion",
    defaultEnabled: true
  },
  {
    id: "stochastic",
    name: "Stochastic (14, 3, 3)",
    category: "Momentum",
    description: "%K / %D oscillator crossover & oversold/overbought zones",
    defaultEnabled: true
  },
  {
    id: "adx14",
    name: "ADX / DMI (14)",
    category: "Trend",
    description: "Directional Movement Index (+DI vs -DI) filtered by ADX trend strength",
    defaultEnabled: true
  },
  {
    id: "cci20",
    name: "CCI (20)",
    category: "Momentum",
    description: "Commodity Channel Index momentum & extreme reversal levels",
    defaultEnabled: true
  },
  {
    id: "williamsR14",
    name: "Williams %R (14)",
    category: "Momentum",
    description: "Momentum oscillator measuring close relative to 14-bar high-low range",
    defaultEnabled: true
  },
  {
    id: "mfi14",
    name: "Money Flow Index (14)",
    category: "Volume",
    description: "Volume-weighted RSI tracking institutional buying/selling pressure",
    defaultEnabled: true
  },
  {
    id: "obv",
    name: "On-Balance Volume (OBV)",
    category: "Volume",
    description: "Cumulative volume flow vs its 10-bar EMA slope",
    defaultEnabled: true
  },
  {
    id: "vwap20",
    name: "Rolling VWAP (20)",
    category: "Volume",
    description: "Price position relative to 20-bar Volume-Weighted Average Price",
    defaultEnabled: true
  },
  {
    id: "supertrend",
    name: "SuperTrend (10, 3)",
    category: "Trend",
    description: "ATR-based trailing trend-following stop-and-reverse signal",
    defaultEnabled: true
  },
  {
    id: "ichimoku",
    name: "Ichimoku (9 / 26)",
    category: "Trend",
    description: "Tenkan-sen vs Kijun-sen & price vs Kijun cloud equilibrium",
    defaultEnabled: true
  },
  {
    id: "silverCorr",
    name: "Silver Correlation (SI=F)",
    category: "Cross-Asset",
    description: "Tracks if asset moves same way as Silver or vice versa (inverse) and follows Silver momentum",
    defaultEnabled: true
  },
  {
    id: "parabolicSar",
    name: "Parabolic SAR",
    category: "Trend",
    description: "Stop-and-Reverse trailing trend dots",
    defaultEnabled: false
  },
  {
    id: "roc12",
    name: "Rate of Change (12)",
    category: "Momentum",
    description: "12-bar percentage price velocity",
    defaultEnabled: false
  },
  {
    id: "cmf20",
    name: "Chaikin Money Flow (20)",
    category: "Volume",
    description: "20-bar accumulation/distribution money flow pressure",
    defaultEnabled: false
  }
];

export function isSilverSymbol(symbol: string | undefined): boolean {
  if (!symbol) return false;
  const s = symbol.toUpperCase().replace(/[^A-Z0-9=]/g, "");
  return (
    s === "XAGUSD" ||
    s === "XAGUSDT" ||
    s === "SILVER" ||
    s === "SIF" ||
    s === "SI=F" ||
    s === "XAG" ||
    /^SI[12]$/.test(s)
  );
}

function evaluateBuiltin(
  id: string,
  finalized: readonly Candle[],
  closes: readonly number[],
  silverCandles?: readonly Candle[] | null,
  symbol?: string
): { item: IndicatorSignalItem; silverInfo?: SilverCorrelationInfo | null } | null {
  const n = closes.length;
  const lastClose = closes[n - 1]!;

  switch (id) {
    case "rsi14": {
      const val = rsi(closes, 14);
      if (val === null) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Neutral momentum zone (45–55)";
      if (val <= 30) {
        vote = "BUY";
        reason = "Oversold (<30) bounce setup";
      } else if (val >= 70) {
        vote = "SELL";
        reason = "Overbought (>70) pullback risk";
      } else if (val >= 55) {
        vote = "BUY";
        reason = "Bullish momentum (>55)";
      } else if (val <= 45) {
        vote = "SELL";
        reason = "Bearish momentum (<45)";
      }
      return {
        item: {
          id,
          name: "RSI (14)",
          category: "Momentum",
          vote,
          valueText: val.toFixed(1),
          reason
        }
      };
    }

    case "macd": {
      const m = macdFull(closes, 12, 26, 9);
      if (!m) return null;
      const normHist = lastClose > 0 ? m.histogram / lastClose : 0;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "MACD near signal line";
      if (m.histogram > 0 && m.macd > m.signal) {
        vote = "BUY";
        reason = m.macd > 0 ? "Bullish above zero & signal" : "Bullish crossover above signal";
      } else if (m.histogram < 0 && m.macd < m.signal) {
        vote = "SELL";
        reason = m.macd < 0 ? "Bearish below zero & signal" : "Bearish crossover below signal";
      }
      return {
        item: {
          id,
          name: "MACD (12, 26, 9)",
          category: "Momentum",
          vote,
          valueText: `${normHist >= 0 ? "+" : ""}${(normHist * 100).toFixed(3)}%`,
          reason
        }
      };
    }

    case "ema9_21": {
      const ema9 = emaSeries(closes, 9);
      const ema21 = emaSeries(closes, 21);
      const f = ema9[n - 1]!;
      const s = ema21[n - 1]!;
      const spread = s > 0 ? (f - s) / s : 0;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "EMA 9 & 21 converged";
      if (spread > 0.0005) {
        vote = "BUY";
        reason = "EMA 9 above EMA 21 (uptrend)";
      } else if (spread < -0.0005) {
        vote = "SELL";
        reason = "EMA 9 below EMA 21 (downtrend)";
      }
      return {
        item: {
          id,
          name: "EMA Cross (9 / 21)",
          category: "Trend",
          vote,
          valueText: `${spread >= 0 ? "+" : ""}${(spread * 100).toFixed(2)}%`,
          reason
        }
      };
    }

    case "sma10_20": {
      const cross = smaCrossover(closes, 10, 20);
      if (!cross) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "SMA 10 & 20 flat";
      if (cross.spreadPct > 0.0005) {
        vote = "BUY";
        reason = "SMA 10 above SMA 20";
      } else if (cross.spreadPct < -0.0005) {
        vote = "SELL";
        reason = "SMA 10 below SMA 20";
      }
      return {
        item: {
          id,
          name: "SMA Cross (10 / 20)",
          category: "Trend",
          vote,
          valueText: `${cross.spreadPct >= 0 ? "+" : ""}${(cross.spreadPct * 100).toFixed(2)}%`,
          reason
        }
      };
    }

    case "bollinger": {
      const bb = bollingerBands(closes, 20, 2);
      if (!bb) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Price near middle band";
      if (bb.percentB <= 0.15) {
        vote = "BUY";
        reason = "Near/below lower band (oversold bounce)";
      } else if (bb.percentB >= 0.85) {
        vote = "SELL";
        reason = "Near/above upper band (overbought)";
      } else if (bb.zScore > 0.4) {
        vote = "BUY";
        reason = "Above 20-SMA midline with momentum";
      } else if (bb.zScore < -0.4) {
        vote = "SELL";
        reason = "Below 20-SMA midline";
      }
      return {
        item: {
          id,
          name: "Bollinger Bands (20, 2)",
          category: "Volatility",
          vote,
          valueText: `${(bb.percentB * 100).toFixed(0)}%B`,
          reason
        }
      };
    }

    case "stochastic": {
      const st = stochastic(finalized, 14, 3, 3);
      if (!st) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Mid-range stochastic";
      if (st.k < 20 || (st.k > st.d && st.k < 80)) {
        vote = "BUY";
        reason = st.k < 20 ? "Oversold (<20)" : "%K crossed above %D";
      } else if (st.k > 80 || (st.k < st.d && st.k > 20)) {
        vote = "SELL";
        reason = st.k > 80 ? "Overbought (>80)" : "%K crossed below %D";
      }
      return {
        item: {
          id,
          name: "Stochastic (14, 3, 3)",
          category: "Momentum",
          vote,
          valueText: `${st.k.toFixed(0)}/${st.d.toFixed(0)}`,
          reason
        }
      };
    }

    case "adx14": {
      const dmi = adx(finalized, 14);
      if (!dmi) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Weak/choppy trend (ADX < 20)";
      if (dmi.adx >= 18) {
        if (dmi.plusDI > dmi.minusDI + 2) {
          vote = "BUY";
          reason = `+DI (${dmi.plusDI.toFixed(0)}) leads -DI (${dmi.minusDI.toFixed(0)})`;
        } else if (dmi.minusDI > dmi.plusDI + 2) {
          vote = "SELL";
          reason = `-DI (${dmi.minusDI.toFixed(0)}) leads +DI (${dmi.plusDI.toFixed(0)})`;
        }
      }
      return {
        item: {
          id,
          name: "ADX / DMI (14)",
          category: "Trend",
          vote,
          valueText: `ADX ${dmi.adx.toFixed(1)}`,
          reason
        }
      };
    }

    case "cci20": {
      const val = cci(finalized, 20);
      if (val === null) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "CCI within neutral zone (-25..+25)";
      if (val > 100) {
        vote = "BUY";
        reason = "Strong bullish CCI momentum (>+100)";
      } else if (val < -100) {
        vote = "SELL";
        reason = "Strong bearish CCI momentum (<-100)";
      } else if (val > 25) {
        vote = "BUY";
        reason = "Positive CCI momentum";
      } else if (val < -25) {
        vote = "SELL";
        reason = "Negative CCI momentum";
      }
      return {
        item: {
          id,
          name: "CCI (20)",
          category: "Momentum",
          vote,
          valueText: val.toFixed(0),
          reason
        }
      };
    }

    case "williamsR14": {
      const val = williamsR(finalized, 14);
      if (val === null) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Williams %R mid-range";
      if (val <= -80) {
        vote = "BUY";
        reason = "Oversold (≤ -80)";
      } else if (val >= -20) {
        vote = "SELL";
        reason = "Overbought (≥ -20)";
      } else if (val > -45) {
        vote = "BUY";
        reason = "Bullish upper half";
      } else if (val < -55) {
        vote = "SELL";
        reason = "Bearish lower half";
      }
      return {
        item: {
          id,
          name: "Williams %R (14)",
          category: "Momentum",
          vote,
          valueText: val.toFixed(1),
          reason
        }
      };
    }

    case "mfi14": {
      const val = mfi(finalized, 14);
      if (val === null) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Balanced money flow";
      if (val <= 20) {
        vote = "BUY";
        reason = "Money flow oversold (≤ 20)";
      } else if (val >= 80) {
        vote = "SELL";
        reason = "Money flow overbought (≥ 80)";
      } else if (val >= 55) {
        vote = "BUY";
        reason = "Net money inflow (>55)";
      } else if (val <= 45) {
        vote = "SELL";
        reason = "Net money outflow (<45)";
      }
      return {
        item: {
          id,
          name: "Money Flow Index (14)",
          category: "Volume",
          vote,
          valueText: val.toFixed(1),
          reason
        }
      };
    }

    case "obv": {
      const res = obvTrend(finalized, 10);
      if (!res) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "OBV flat vs EMA";
      if (res.bullish) {
        vote = "BUY";
        reason = "OBV rising above its 10-EMA (accumulation)";
      } else if (res.emaSlope < -0.001) {
        vote = "SELL";
        reason = "OBV falling (distribution)";
      }
      return {
        item: {
          id,
          name: "On-Balance Volume (OBV)",
          category: "Volume",
          vote,
          valueText: `${res.emaSlope >= 0 ? "+" : ""}${(res.emaSlope * 100).toFixed(1)}%`,
          reason
        }
      };
    }

    case "vwap20": {
      const res = vwap(finalized, 20);
      if (!res) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Trading at 20-bar VWAP";
      if (res.deviationPct > 0.001) {
        vote = "BUY";
        reason = "Price above 20-bar VWAP";
      } else if (res.deviationPct < -0.001) {
        vote = "SELL";
        reason = "Price below 20-bar VWAP";
      }
      return {
        item: {
          id,
          name: "Rolling VWAP (20)",
          category: "Volume",
          vote,
          valueText: `${res.deviationPct >= 0 ? "+" : ""}${(res.deviationPct * 100).toFixed(2)}%`,
          reason
        }
      };
    }

    case "supertrend": {
      const st = supertrend(finalized, 10, 3);
      if (!st) return null;
      const vote: IndicatorVote = st.trend === 1 ? "BUY" : "SELL";
      return {
        item: {
          id,
          name: "SuperTrend (10, 3)",
          category: "Trend",
          vote,
          valueText: st.trend === 1 ? "Bullish" : "Bearish",
          reason: st.trend === 1 ? "Price above SuperTrend support" : "Price below SuperTrend resistance"
        }
      };
    }

    case "ichimoku": {
      const ich = ichimoku(finalized, 9, 26);
      if (!ich) return null;
      let vote: IndicatorVote = "NEUTRAL";
      let reason = "Tenkan/Kijun neutral";
      if (ich.tenkan > ich.kijun && lastClose > ich.kijun) {
        vote = "BUY";
        reason = "Tenkan > Kijun & price above Kijun";
      } else if (ich.tenkan < ich.kijun && lastClose < ich.kijun) {
        vote = "SELL";
        reason = "Tenkan < Kijun & price below Kijun";
      }
      const spreadPct = ich.kijun > 0 ? ((ich.tenkan - ich.kijun) / ich.kijun) * 100 : 0;
      return {
        item: {
          id,
          name: "Ichimoku (9 / 26)",
          category: "Trend",
          vote,
          valueText: `${spreadPct >= 0 ? "+" : ""}${spreadPct.toFixed(2)}%`,
          reason
        }
      };
    }

    case "silverCorr": {
      if (isSilverSymbol(symbol)) {
        const ret3 = safeLogReturn(lastClose, closes[Math.max(0, n - 4)]!);
        const vote: IndicatorVote = ret3 > 0.0005 ? "BUY" : ret3 < -0.0005 ? "SELL" : "NEUTRAL";
        const info: SilverCorrelationInfo = {
          correlation: 1,
          alignment: "same",
          silverReturn: ret3,
          vote
        };
        return {
          silverInfo: info,
          item: {
            id,
            name: "Silver Correlation (SI=F)",
            category: "Cross-Asset",
            vote,
            valueText: "+1.00 (Self)",
            reason: "Chart is Silver; following Silver momentum"
          }
        };
      }

      if (!silverCandles || silverCandles.length < 12) {
        return {
          silverInfo: null,
          item: {
            id,
            name: "Silver Correlation (SI=F)",
            category: "Cross-Asset",
            vote: "NEUTRAL",
            valueText: "N/A",
            reason: "Silver (SI=F) feed unavailable"
          }
        };
      }

      const info = silverCorrelation(finalized, silverCandles, 24);
      if (!info) {
        return {
          silverInfo: null,
          item: {
            id,
            name: "Silver Correlation (SI=F)",
            category: "Cross-Asset",
            vote: "NEUTRAL",
            valueText: "N/A",
            reason: "Insufficient Silver bars for correlation"
          }
        };
      }

      const alignText =
        info.alignment === "same"
          ? "Same way as Silver"
          : info.alignment === "inverse"
          ? "Vice versa (inverse to Silver)"
          : "Uncorrelated to Silver";
      const silverDir = info.silverReturn > 0.0005 ? "Silver UP" : info.silverReturn < -0.0005 ? "Silver DOWN" : "Silver flat";
      return {
        silverInfo: info,
        item: {
          id,
          name: "Silver Correlation (SI=F)",
          category: "Cross-Asset",
          vote: info.vote,
          valueText: `${info.correlation >= 0 ? "+" : ""}${info.correlation.toFixed(2)}`,
          reason: `${alignText} · ${silverDir}`
        }
      };
    }

    case "parabolicSar": {
      const ps = parabolicSar(finalized);
      if (!ps) return null;
      return {
        item: {
          id,
          name: "Parabolic SAR",
          category: "Trend",
          vote: ps.trend === 1 ? "BUY" : "SELL",
          valueText: ps.trend === 1 ? "Bull" : "Bear",
          reason: ps.trend === 1 ? "SAR dots below price" : "SAR dots above price"
        }
      };
    }

    case "roc12": {
      const val = roc(closes, 12);
      if (val === null) return null;
      const vote: IndicatorVote = val > 0.25 ? "BUY" : val < -0.25 ? "SELL" : "NEUTRAL";
      return {
        item: {
          id,
          name: "Rate of Change (12)",
          category: "Momentum",
          vote,
          valueText: `${val >= 0 ? "+" : ""}${val.toFixed(2)}%`,
          reason: vote === "BUY" ? "Positive price velocity" : vote === "SELL" ? "Negative price velocity" : "Flat 12-bar velocity"
        }
      };
    }

    case "cmf20": {
      const val = cmf(finalized, 20);
      if (val === null) return null;
      const vote: IndicatorVote = val > 0.05 ? "BUY" : val < -0.05 ? "SELL" : "NEUTRAL";
      return {
        item: {
          id,
          name: "Chaikin Money Flow (20)",
          category: "Volume",
          vote,
          valueText: `${val >= 0 ? "+" : ""}${val.toFixed(2)}`,
          reason: vote === "BUY" ? "Buying pressure (CMF > 0.05)" : vote === "SELL" ? "Selling pressure (CMF < -0.05)" : "Neutral money flow"
        }
      };
    }

    default:
      return null;
  }
}

function evaluateCustom(
  cfg: CustomIndicatorConfig,
  finalized: readonly Candle[],
  closes: readonly number[]
): IndicatorSignalItem | null {
  if (!cfg.enabled) return null;
  const period = Math.max(2, Math.min(200, Math.round(cfg.period || 14)));
  const slowPeriod = Math.max(period + 1, Math.min(300, Math.round(cfg.slowPeriod || period * 2)));
  const n = closes.length;

  switch (cfg.type) {
    case "ema_cross": {
      if (n < slowPeriod) return null;
      const f = emaSeries(closes, period)[n - 1]!;
      const s = emaSeries(closes, slowPeriod)[n - 1]!;
      const spread = s > 0 ? (f - s) / s : 0;
      const vote: IndicatorVote = spread > 0.0005 ? "BUY" : spread < -0.0005 ? "SELL" : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `EMA (${period}/${slowPeriod})`,
        category: "Custom",
        vote,
        valueText: `${spread >= 0 ? "+" : ""}${(spread * 100).toFixed(2)}%`,
        reason: `Custom EMA ${period}/${slowPeriod} crossover`
      };
    }
    case "sma_cross": {
      const cross = smaCrossover(closes, period, slowPeriod);
      if (!cross) return null;
      const vote: IndicatorVote =
        cross.spreadPct > 0.0005 ? "BUY" : cross.spreadPct < -0.0005 ? "SELL" : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `SMA (${period}/${slowPeriod})`,
        category: "Custom",
        vote,
        valueText: `${cross.spreadPct >= 0 ? "+" : ""}${(cross.spreadPct * 100).toFixed(2)}%`,
        reason: `Custom SMA ${period}/${slowPeriod} crossover`
      };
    }
    case "rsi": {
      const val = rsi(closes, period);
      if (val === null) return null;
      const vote: IndicatorVote =
        val <= 30 || val >= 55 ? "BUY" : val >= 70 || val <= 45 ? "SELL" : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `RSI (${period})`,
        category: "Custom",
        vote,
        valueText: val.toFixed(1),
        reason: `Custom RSI (${period})`
      };
    }
    case "cci": {
      const val = cci(finalized, period);
      if (val === null) return null;
      const vote: IndicatorVote = val > 25 ? "BUY" : val < -25 ? "SELL" : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `CCI (${period})`,
        category: "Custom",
        vote,
        valueText: val.toFixed(0),
        reason: `Custom CCI (${period})`
      };
    }
    case "williams_r": {
      const val = williamsR(finalized, period);
      if (val === null) return null;
      const vote: IndicatorVote =
        val <= -80 || (val > -45 && val < -20) ? "BUY" : val >= -20 || val < -55 ? "SELL" : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `Williams %R (${period})`,
        category: "Custom",
        vote,
        valueText: val.toFixed(1),
        reason: `Custom Williams %R (${period})`
      };
    }
    case "roc": {
      const val = roc(closes, period);
      if (val === null) return null;
      const vote: IndicatorVote = val > 0.25 ? "BUY" : val < -0.25 ? "SELL" : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `ROC (${period})`,
        category: "Custom",
        vote,
        valueText: `${val >= 0 ? "+" : ""}${val.toFixed(2)}%`,
        reason: `Custom ROC (${period})`
      };
    }
    case "bollinger": {
      const bb = bollingerBands(closes, period, 2);
      if (!bb) return null;
      const vote: IndicatorVote =
        bb.percentB <= 0.15 || (bb.zScore > 0.4 && bb.percentB < 0.85)
          ? "BUY"
          : bb.percentB >= 0.85 || bb.zScore < -0.4
          ? "SELL"
          : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `Bollinger (${period})`,
        category: "Custom",
        vote,
        valueText: `${(bb.percentB * 100).toFixed(0)}%B`,
        reason: `Custom Bollinger (${period})`
      };
    }
    case "stochastic": {
      const st = stochastic(finalized, period, 3, 3);
      if (!st) return null;
      const vote: IndicatorVote =
        st.k < 20 || (st.k > st.d && st.k < 80)
          ? "BUY"
          : st.k > 80 || (st.k < st.d && st.k > 20)
          ? "SELL"
          : "NEUTRAL";
      return {
        id: cfg.id,
        name: cfg.name || `Stochastic (${period})`,
        category: "Custom",
        vote,
        valueText: `${st.k.toFixed(0)}/${st.d.toFixed(0)}`,
        reason: `Custom Stochastic (${period})`
      };
    }
  }
}

export function evaluateIndicatorConsensus(input: {
  candles: readonly Candle[];
  silverCandles?: readonly Candle[] | null;
  symbol?: string;
  enabledIndicators?: readonly string[];
  customIndicators?: readonly CustomIndicatorConfig[];
  consensusMajorityRatio?: number;
}): IndicatorConsensus | null {
  const finalized = input.candles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);

  if (finalized.length < MIN_FINALIZED_CANDLES) {
    return null;
  }

  const closes = finalized.map((c) => c.close);
  const enabledList = Array.isArray(input.enabledIndicators)
    ? input.enabledIndicators
    : DEFAULT_ENABLED_INDICATORS;

  const indicators: IndicatorSignalItem[] = [];
  let silverInfo: SilverCorrelationInfo | null = null;

  for (const id of enabledList) {
    const res = evaluateBuiltin(id, finalized, closes, input.silverCandles, input.symbol);
    if (res) {
      indicators.push(res.item);
      if (res.silverInfo !== undefined) {
        silverInfo = res.silverInfo;
      }
    }
  }

  for (const custom of input.customIndicators ?? []) {
    const item = evaluateCustom(custom, finalized, closes);
    if (item) {
      indicators.push(item);
    }
  }

  let buyCount = 0;
  let sellCount = 0;
  let neutralCount = 0;
  for (const ind of indicators) {
    if (ind.vote === "BUY") buyCount++;
    else if (ind.vote === "SELL") sellCount++;
    else neutralCount++;
  }

  const totalCount = indicators.length;
  const buyRatio = totalCount > 0 ? buyCount / totalCount : 0;
  const sellRatio = totalCount > 0 ? sellCount / totalCount : 0;
  const majorityRatio = Math.min(0.85, Math.max(0.45, input.consensusMajorityRatio ?? 0.5));

  let consensusSignal: DirectionSignal = "NEUTRAL";
  if (totalCount > 0) {
    if (buyCount > sellCount && buyRatio >= majorityRatio) {
      consensusSignal = "UP";
    } else if (sellCount > buyCount && sellRatio >= majorityRatio) {
      consensusSignal = "DOWN";
    }
  }

  return {
    buyCount,
    sellCount,
    neutralCount,
    totalCount,
    consensusSignal,
    buyRatio,
    sellRatio,
    agreementPct: totalCount > 0 ? Math.max(buyCount, sellCount) / totalCount : 0,
    silverCorrelation: silverInfo,
    indicators
  };
}

export interface IndicatorToggleRow {
  id: string;
  name: string;
  category: IndicatorCategory;
  description: string;
  enabled: boolean;
  isCustom: boolean;
  vote: IndicatorVote | null;
  valueText: string | null;
  reason: string | null;
}

export function buildIndicatorToggleList(input: {
  enabledIndicators?: readonly string[];
  customIndicators?: readonly CustomIndicatorConfig[];
  consensus?: IndicatorConsensus | null;
}): IndicatorToggleRow[] {
  const enabledSet = new Set(
    Array.isArray(input.enabledIndicators)
      ? input.enabledIndicators
      : DEFAULT_ENABLED_INDICATORS
  );
  const evaluatedMap = new Map(
    (input.consensus?.indicators ?? []).map((item) => [item.id, item])
  );

  const rows: IndicatorToggleRow[] = [];
  for (const def of BUILTIN_INDICATOR_DEFS) {
    const enabled = enabledSet.has(def.id);
    if (!def.defaultEnabled && !enabled) {
      continue;
    }
    const evaluated = enabled ? evaluatedMap.get(def.id) ?? null : null;
    rows.push({
      id: def.id,
      name: def.name,
      category: def.category,
      description: def.description,
      enabled,
      isCustom: false,
      vote: evaluated?.vote ?? null,
      valueText: evaluated?.valueText ?? null,
      reason: evaluated?.reason ?? null
    });
  }

  for (const custom of input.customIndicators ?? []) {
    const evaluated = custom.enabled ? evaluatedMap.get(custom.id) ?? null : null;
    rows.push({
      id: custom.id,
      name: custom.name,
      category: "Custom",
      description: `Custom ${custom.type.toUpperCase()} (${custom.period})`,
      enabled: custom.enabled,
      isCustom: true,
      vote: evaluated?.vote ?? null,
      valueText: evaluated?.valueText ?? null,
      reason: evaluated?.reason ?? null
    });
  }

  return rows;
}
