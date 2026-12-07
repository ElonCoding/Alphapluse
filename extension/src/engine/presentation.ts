import type {
  DataQualityStatus,
  DataSourceKind,
  DirectionSignal,
  FeatureContribution,
  ForecastResult,
  IndicatorConsensus
} from "../types/market.ts";

export interface RegimeInfo {
  title: string;
  mood: "bullish" | "bearish" | "caution" | "neutral";
  hint: string;
}

export interface QualityInfo {
  label: string;
  tone: "good" | "warn" | "bad";
}

export interface DriverDisplay {
  label: string;
  valueText: string;
  impactLabel: string;
  impact: "bullish" | "bearish" | "neutral";
}

export function formatRegimeLabel(regime: string): RegimeInfo {
  switch (regime) {
    case "steady_uptrend":
      return {
        title: "Steady Uptrend",
        mood: "bullish",
        hint: "Smooth upward trend with calm price action"
      };
    case "high_vol_uptrend":
      return {
        title: "Volatile Uptrend",
        mood: "bullish",
        hint: "Trending higher with wide price swings"
      };
    case "steady_downtrend":
      return {
        title: "Steady Downtrend",
        mood: "bearish",
        hint: "Smooth downward trend with calm price action"
      };
    case "high_vol_downtrend":
      return {
        title: "Volatile Downtrend",
        mood: "bearish",
        hint: "Trending lower with wide price swings"
      };
    case "high_vol_chop":
      return {
        title: "Choppy Swing",
        mood: "caution",
        hint: "Sharp moves without a clear direction"
      };
    case "low_vol_range":
      return {
        title: "Quiet Range",
        mood: "neutral",
        hint: "Sideways movement in a tight band"
      };
    default:
      return {
        title: "Warming Up",
        mood: "neutral",
        hint: "Waiting for enough candle history"
      };
  }
}

export function formatDataSourceLabel(source: DataSourceKind): string {
  switch (source) {
    case "binance_public":
      return "Binance Spot";
    case "yahoo_public":
      return "Yahoo Finance";
    case "dom_fallback":
      return "Chart DOM";
    case "synthetic_demo":
      return "Demo Feed";
  }
}

export function formatQualityLabel(quality: DataQualityStatus): QualityInfo {
  switch (quality) {
    case "healthy":
      return { label: "Live", tone: "good" };
    case "degraded":
      return { label: "Partial", tone: "warn" };
    case "stale":
      return { label: "Stale", tone: "bad" };
    case "insufficient":
      return { label: "Loading", tone: "warn" };
  }
}

export interface SparklineGeometry {
  width: number;
  height: number;
  pointsAttr: string;
  areaPath: string;
  lastX: number;
  lastY: number;
  changePct: number;
}

export function computeSparklineGeometry(
  closes: readonly number[],
  width = 128,
  height = 28,
  padX = 2,
  padY = 3
): SparklineGeometry | null {
  const valid = closes.filter((v) => Number.isFinite(v));
  if (valid.length < 2) return null;

  let min = Infinity;
  let max = -Infinity;
  for (const v of valid) {
    if (v < min) min = v;
    if (v > max) max = v;
  }

  const isFlat = max === min;
  const span = max - min;
  const stepX = (width - padX * 2) / (valid.length - 1);

  const pts = valid.map((v, i) => {
    const x = padX + i * stepX;
    const y = isFlat
      ? height / 2
      : padY + (1 - (v - min) / span) * (height - padY * 2);
    return { x, y };
  });

  const pointsAttr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath =
    `M ${pts[0]!.x.toFixed(1)} ${height} ` +
    pts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") +
    ` L ${pts[pts.length - 1]!.x.toFixed(1)} ${height} Z`;

  const first = valid[0]!;
  const lastVal = valid[valid.length - 1]!;
  const changePct = first > 0 ? (lastVal - first) / first : 0;
  const lastPt = pts[pts.length - 1]!;

  return {
    width,
    height,
    pointsAttr,
    areaPath,
    lastX: lastPt.x,
    lastY: lastPt.y,
    changePct
  };
}

export function formatConvictionLabel(confidence: number, abstained: boolean): string {
  if (abstained || !Number.isFinite(confidence) || confidence <= 0) return "No Clear Edge";
  if (confidence >= 0.7) return "Strong Edge";
  if (confidence >= 0.58) return "Moderate Edge";
  return "Slight Edge";
}

export function getIndicatorTooltip(feature: string): string {
  switch (feature) {
    case "rsi14":
      return "RSI (14): Momentum gauge (0–100). Above 70 is overbought; below 30 is oversold.";
    case "emaFastSlowSpread":
      return "EMA 9/21: Short-term vs medium-term trend spread. Positive means upward trend.";
    case "macdHistogram":
      return "MACD Histogram: Measures trend acceleration or deceleration.";
    case "bollingerZ":
      return "Bollinger Z-score: How far price is from its 20-bar average in standard deviations.";
    case "atrNormalized":
      return "ATR (14): Average True Range as % of price — measures typical candle swing size.";
    case "realizedVol12":
      return "Realized Vol (12): Recent 12-bar price volatility.";
    case "volumeZ20":
      return "Volume Z-score: Current volume compared to the 20-bar average.";
    case "logReturn1":
      return "1-bar Return: Price change over the most recent finalized candle.";
    case "logReturn3":
      return "3-bar Return: Price change over the last 3 finalized candles.";
    case "logReturn6":
      return "6-bar Return: Price change over the last 6 finalized candles.";
    case "knnEuclidean":
      return "kNN Pattern Match: Compares current market shape to similar past candles.";
    default:
      return "Quantitative market feature.";
  }
}

export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return "--";
  const abs = Math.abs(price);
  if (abs >= 1000) {
    return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (abs >= 1) {
    return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  if (abs > 0 && abs < 0.01) {
    return price.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 8 });
  }
  return price.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

export function formatPercent(val: number, signed = true, decimals = 2): string {
  if (!Number.isFinite(val)) return "--";
  const pct = val * 100;
  const sign = signed && pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(decimals)}%`;
}

export function formatSignalTitle(signal: DirectionSignal, abstained: boolean): string {
  if (abstained || signal === "NEUTRAL") return "◆ STAY NEUTRAL";
  return signal === "UP" ? "▲ BUY" : "▼ SELL";
}

export function buildPlainSummary(forecast: ForecastResult): string {
  if (forecast.dataQuality === "stale") {
    return "Price feed is outdated — waiting for fresh candle data.";
  }
  if (forecast.dataQuality === "insufficient") {
    if (forecast.dataSource === "dom_fallback") {
      return `Learning live chart prices (${forecast.candleCount}/30 bars collected).`;
    }
    return "Gathering chart history — signal unlocks once enough candles load.";
  }

  const pUp = Math.round(forecast.probabilities.up * 100);
  const pDown = Math.round(forecast.probabilities.down * 100);
  const regime = formatRegimeLabel(forecast.regime);

  if (forecast.abstained || forecast.signal === "NEUTRAL") {
    return `No clear edge yet — Up (${pUp}%) and Down (${pDown}%) are too close to call.`;
  }

  const conf = Math.round(forecast.confidence * 100);
  const alignsWithSignal =
    (forecast.signal === "UP" && forecast.expectedReturn > 0) ||
    (forecast.signal === "DOWN" && forecast.expectedReturn < 0);
  const showMove = alignsWithSignal && Math.abs(forecast.expectedReturn) >= 0.00005;
  const moveSuffix = showMove ? ` (est. ${formatPercent(forecast.expectedReturn, true, 2)})` : "";

  const ic = forecast.indicatorConsensus;
  const consensusSuffix =
    ic && ic.totalCount > 0
      ? ` · ${ic.buyCount}/${ic.totalCount} BUY`
      : "";

  if (forecast.signal === "UP") {
    return `${conf}% chance next bar closes higher · ${regime.title}${moveSuffix}${consensusSuffix}.`;
  }
  return `${conf}% chance next bar closes lower · ${regime.title}${moveSuffix}${
    ic && ic.totalCount > 0 ? ` · ${ic.sellCount}/${ic.totalCount} SELL` : ""
  }.`;
}

export function formatConsensusSummary(consensus: IndicatorConsensus): string {
  const verdict =
    consensus.consensusSignal === "UP"
      ? "BUY"
      : consensus.consensusSignal === "DOWN"
      ? "SELL"
      : "STAY NEUTRAL";
  return `${consensus.buyCount} BUY · ${consensus.sellCount} SELL (${consensus.totalCount} active → ${verdict})`;
}

export function formatSilverBadge(consensus: IndicatorConsensus): string | null {
  const sc = consensus.silverCorrelation;
  if (!sc) return null;
  const dir =
    sc.alignment === "same"
      ? "Same as Silver"
      : sc.alignment === "inverse"
      ? "Inverse to Silver"
      : "Uncorrelated";
  const voteSuffix = sc.vote === "BUY" || sc.vote === "SELL" ? ` → ${sc.vote}` : "";
  return `Silver (${sc.correlation >= 0 ? "+" : ""}${sc.correlation.toFixed(2)}): ${dir}${voteSuffix}`;
}

export function formatDriverDisplay(c: FeatureContribution): DriverDisplay {
  let valueText = "";
  let impactLabel = c.impact === "bullish" ? "BULLISH" : c.impact === "bearish" ? "BEARISH" : "STAY NEUTRAL";

  if (c.feature === "rsi14") {
    valueText = c.value.toFixed(1);
    if (c.value >= 70) impactLabel = "OVERBOUGHT";
    else if (c.value <= 30) impactLabel = "OVERSOLD";
  } else if (c.feature === "knnEuclidean") {
    const edgePct = Math.round(c.value * 100);
    valueText = `${edgePct > 0 ? "+" : ""}${edgePct}%`;
  } else if (
    c.feature === "logReturn1" ||
    c.feature === "logReturn3" ||
    c.feature === "logReturn6" ||
    c.feature === "emaFastSlowSpread" ||
    c.feature === "atrNormalized" ||
    c.feature === "realizedVol12"
  ) {
    valueText = formatPercent(c.value, c.feature !== "atrNormalized" && c.feature !== "realizedVol12", 2);
  } else if (c.feature === "bollingerZ" || c.feature === "volumeZ20") {
    valueText = `${c.value >= 0 ? "+" : ""}${c.value.toFixed(2)}σ`;
  } else {
    valueText = c.value.toFixed(4);
  }

  return {
    label: c.label,
    valueText,
    impactLabel,
    impact: c.impact
  };
}

export function formatFreshness(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "--";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.round(sec / 60);
  return `${min}m`;
}
