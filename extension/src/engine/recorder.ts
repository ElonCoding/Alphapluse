import type { ForecastResult, RecordedReading, TradingStyle } from "../types/market.ts";

export const MAX_RECORDINGS = 120;

export function createReadingRecord(
  forecast: ForecastResult,
  tradingStyle?: TradingStyle
): RecordedReading {
  const style: TradingStyle = tradingStyle ?? forecast.tradingStyle ?? "intraday";
  const price =
    forecast.liveChartPrice !== undefined && forecast.liveChartPrice !== null
      ? forecast.liveChartPrice
      : forecast.priceContext?.currentClose ?? null;

  return {
    id: `rec_${forecast.symbol}_${forecast.interval}_${forecast.generatedAt}`,
    recordedAt: forecast.generatedAt,
    symbol: forecast.symbol,
    exchange: forecast.exchange,
    interval: forecast.interval,
    tradingStyle: style,
    price,
    signal: forecast.signal,
    confidence: forecast.confidence,
    abstained: forecast.abstained,
    consensusBuy: forecast.indicatorConsensus?.buyCount ?? 0,
    consensusSell: forecast.indicatorConsensus?.sellCount ?? 0,
    consensusTotal: forecast.indicatorConsensus?.totalCount ?? 0,
    regime: forecast.regime,
    dataSource: forecast.dataSource
  };
}

export function appendReadingRecord(
  existing: readonly RecordedReading[],
  next: RecordedReading,
  options?: { minIntervalMs?: number; force?: boolean; maxItems?: number }
): { recordings: RecordedReading[]; added: boolean } {
  const minIntervalMs = options?.minIntervalMs ?? 60_000;
  const maxItems = options?.maxItems ?? MAX_RECORDINGS;
  const force = options?.force ?? false;

  if (!force && existing.length > 0) {
    const latest = existing[0]!;
    const sameStream =
      latest.symbol === next.symbol &&
      latest.interval === next.interval &&
      latest.tradingStyle === next.tradingStyle;
    const sameVerdict =
      latest.signal === next.signal && latest.abstained === next.abstained;
    const withinWindow = next.recordedAt - latest.recordedAt < minIntervalMs;

    if (sameStream && sameVerdict && withinWindow) {
      return { recordings: [...existing], added: false };
    }
  }

  const updated = [next, ...existing].slice(0, maxItems);
  return { recordings: updated, added: true };
}

export function filterRecordings(
  records: readonly RecordedReading[],
  filters?: {
    symbol?: string;
    interval?: string;
    tradingStyle?: TradingStyle;
  }
): RecordedReading[] {
  if (!filters) return [...records];
  return records.filter((r) => {
    if (filters.symbol && r.symbol !== filters.symbol) return false;
    if (filters.interval && r.interval !== filters.interval) return false;
    if (filters.tradingStyle && r.tradingStyle !== filters.tradingStyle) return false;
    return true;
  });
}
