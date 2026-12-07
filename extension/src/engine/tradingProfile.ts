import type {
  Candle,
  ExtensionSettings,
  HistoricalBarSummary,
  HistoricalSummary,
  TimeframeMode,
  TradingProfilePreset,
  TradingStyle
} from "../types/market.ts";
import { mapIntervalToBinance } from "./dataSource.ts";

export const SUPPORTED_TIMEFRAMES: readonly string[] = [
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "4h",
  "1d",
  "1w"
];

export const TRADING_PROFILES: Record<TradingStyle, TradingProfilePreset> = {
  scalping: {
    style: "scalping",
    label: "Scalping",
    shortTag: "SCALP",
    description: "Fast micro-momentum entries on 1m–5m charts",
    recommendedTimeframes: ["1m", "3m", "5m"],
    defaultTimeframe: "1m",
    abstainThreshold: 0.48,
    consensusMajorityRatio: 0.5,
    minMargin: 0.04,
    horizonLabel: "Next 3–5 bars",
    riskNote: "Tight stops · rapid signal cadence"
  },
  intraday: {
    style: "intraday",
    label: "Intraday",
    shortTag: "INTRADAY",
    description: "Same-day session setups on 5m–1h structure",
    recommendedTimeframes: ["5m", "15m", "30m", "1h"],
    defaultTimeframe: "15m",
    abstainThreshold: 0.52,
    consensusMajorityRatio: 0.5,
    minMargin: 0.06,
    horizonLabel: "Intraday session",
    riskNote: "Balanced edge · session momentum"
  },
  swing: {
    style: "swing",
    label: "Swing Trading",
    shortTag: "SWING",
    description: "Multi-day trend & pullback setups on 1h–1d",
    recommendedTimeframes: ["1h", "4h", "1d"],
    defaultTimeframe: "4h",
    abstainThreshold: 0.55,
    consensusMajorityRatio: 0.55,
    minMargin: 0.07,
    horizonLabel: "Multi-day swing",
    riskNote: "Higher conviction · wider stops"
  },
  position: {
    style: "position",
    label: "Position / Long-Term",
    shortTag: "POSITION",
    description: "Macro trend & multi-week holds on 4h–1w",
    recommendedTimeframes: ["4h", "1d", "1w"],
    defaultTimeframe: "1d",
    abstainThreshold: 0.58,
    consensusMajorityRatio: 0.6,
    minMargin: 0.08,
    horizonLabel: "Multi-week trend",
    riskNote: "Macro filter · low noise"
  },
  custom: {
    style: "custom",
    label: "Custom / Any Trade",
    shortTag: "CUSTOM",
    description: "Your own timeframe & indicator calibration",
    recommendedTimeframes: ["1m", "5m", "15m", "1h", "4h", "1d"],
    defaultTimeframe: "15m",
    abstainThreshold: 0.52,
    consensusMajorityRatio: 0.5,
    minMargin: 0.06,
    horizonLabel: "Custom horizon",
    riskNote: "User-defined thresholds"
  }
};

export const TRADING_STYLE_ORDER: readonly TradingStyle[] = [
  "scalping",
  "intraday",
  "swing",
  "position",
  "custom"
];

export function getTradingProfile(style?: TradingStyle | null): TradingProfilePreset {
  if (style && TRADING_PROFILES[style]) {
    return TRADING_PROFILES[style];
  }
  return TRADING_PROFILES.intraday;
}

export function normalizePreferredTimeframe(raw?: string | null, fallback = "15m"): string {
  if (!raw || !raw.trim()) return fallback;
  return mapIntervalToBinance(raw.trim());
}

export function resolveEffectiveInterval(
  chartInterval: string | null | undefined,
  settings: Pick<ExtensionSettings, "tradingStyle" | "preferredTimeframe" | "timeframeMode">
): { interval: string; mode: TimeframeMode } {
  const profile = getTradingProfile(settings.tradingStyle);
  const mode: TimeframeMode = settings.timeframeMode === "locked" ? "locked" : "chart_sync";

  if (mode === "locked") {
    const lockedTf = normalizePreferredTimeframe(settings.preferredTimeframe, profile.defaultTimeframe);
    return { interval: lockedTf, mode: "locked" };
  }

  const chartTf = chartInterval && chartInterval.trim()
    ? mapIntervalToBinance(chartInterval)
    : profile.defaultTimeframe;
  return { interval: chartTf, mode: "chart_sync" };
}

export interface TradingCalibration {
  tradingStyle: TradingStyle;
  abstainThreshold: number;
  consensusMajorityRatio: number;
  minMargin: number;
  horizonLabel: string;
}

export function resolveTradingCalibration(
  settings: Pick<ExtensionSettings, "tradingStyle" | "abstainThreshold" | "consensusMajorityRatio">
): TradingCalibration {
  const style: TradingStyle = settings.tradingStyle && TRADING_PROFILES[settings.tradingStyle]
    ? settings.tradingStyle
    : "intraday";
  const profile = TRADING_PROFILES[style];

  if (style === "custom") {
    return {
      tradingStyle: "custom",
      abstainThreshold: settings.abstainThreshold ?? profile.abstainThreshold,
      consensusMajorityRatio: settings.consensusMajorityRatio ?? profile.consensusMajorityRatio,
      minMargin: profile.minMargin,
      horizonLabel: profile.horizonLabel
    };
  }

  return {
    tradingStyle: style,
    abstainThreshold: profile.abstainThreshold,
    consensusMajorityRatio: profile.consensusMajorityRatio,
    minMargin: profile.minMargin,
    horizonLabel: profile.horizonLabel
  };
}

export function computeHistoricalSummary(
  candles: readonly Candle[] | undefined,
  interval: string,
  recentLimit = 10
): HistoricalSummary | null {
  if (!candles || candles.length === 0) return null;

  const finalized = candles
    .filter((c) => c.isFinal && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.openTime - b.openTime);

  if (finalized.length === 0) return null;

  let periodHigh = -Infinity;
  let periodLow = Infinity;
  for (const c of finalized) {
    if (Number.isFinite(c.high) && c.high > periodHigh) periodHigh = c.high;
    if (Number.isFinite(c.low) && c.low < periodLow) periodLow = c.low;
  }

  const first = finalized[0]!;
  const last = finalized[finalized.length - 1]!;
  if (!Number.isFinite(periodHigh)) periodHigh = last.close;
  if (!Number.isFinite(periodLow)) periodLow = last.close;

  const periodChangePct = first.open > 0 ? (last.close - first.open) / first.open : 0;

  const recentBars: HistoricalBarSummary[] = finalized
    .slice(-Math.max(1, recentLimit))
    .reverse()
    .map((c) => ({
      openTime: c.openTime,
      closeTime: c.closeTime,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume
    }));

  return {
    barsLoaded: finalized.length,
    interval,
    periodHigh,
    periodLow,
    periodChangePct,
    oldestBarTime: first.openTime,
    newestBarTime: last.closeTime,
    recentBars
  };
}
