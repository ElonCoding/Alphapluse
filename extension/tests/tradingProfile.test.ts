import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeHistoricalSummary,
  getTradingProfile,
  resolveEffectiveInterval,
  resolveTradingCalibration,
  TRADING_STYLE_ORDER
} from "../src/engine/tradingProfile.ts";
import type { Candle } from "../src/types/market.ts";

function makeCandles(count: number, basePrice = 100): Candle[] {
  const out: Candle[] = [];
  const start = 1_700_000_000_000;
  for (let i = 0; i < count; i++) {
    const open = basePrice + i;
    const close = basePrice + i + 0.5;
    out.push({
      openTime: start + i * 60_000,
      closeTime: start + (i + 1) * 60_000,
      open,
      high: close + 1,
      low: open - 1,
      close,
      volume: 1000 + i * 10,
      isFinal: true
    });
  }
  return out;
}

describe("tradingProfile", () => {
  it("provides presets for all 5 trading styles", () => {
    for (const style of TRADING_STYLE_ORDER) {
      const profile = getTradingProfile(style);
      assert.equal(profile.style, style);
      assert.ok(profile.recommendedTimeframes.length > 0);
      assert.ok(profile.abstainThreshold >= 0.45 && profile.abstainThreshold <= 0.75);
    }
    // Fallback to intraday on undefined
    assert.equal(getTradingProfile(undefined).style, "intraday");
  });

  it("resolves effective interval for chart_sync vs locked mode", () => {
    const synced = resolveEffectiveInterval("15", {
      tradingStyle: "swing",
      preferredTimeframe: "4h",
      timeframeMode: "chart_sync"
    });
    assert.equal(synced.mode, "chart_sync");
    assert.equal(synced.interval, "15m");

    const locked = resolveEffectiveInterval("15", {
      tradingStyle: "swing",
      preferredTimeframe: "4H",
      timeframeMode: "locked"
    });
    assert.equal(locked.mode, "locked");
    assert.equal(locked.interval, "4h");

    // Empty chart interval falls back to style default
    const fallback = resolveEffectiveInterval("", {
      tradingStyle: "scalping",
      preferredTimeframe: "1m",
      timeframeMode: "chart_sync"
    });
    assert.equal(fallback.interval, "1m");
  });

  it("calibrates thresholds by trading style and respects custom settings", () => {
    const scalp = resolveTradingCalibration({
      tradingStyle: "scalping",
      abstainThreshold: 0.52,
      consensusMajorityRatio: 0.5
    });
    const swing = resolveTradingCalibration({
      tradingStyle: "swing",
      abstainThreshold: 0.52,
      consensusMajorityRatio: 0.5
    });
    assert.ok(scalp.abstainThreshold < swing.abstainThreshold);
    assert.ok(scalp.minMargin < swing.minMargin);

    const custom = resolveTradingCalibration({
      tradingStyle: "custom",
      abstainThreshold: 0.67,
      consensusMajorityRatio: 0.75
    });
    assert.equal(custom.abstainThreshold, 0.67);
    assert.equal(custom.consensusMajorityRatio, 0.75);
  });

  it("computes historical summary from finalized candles and ignores intrabar candles", () => {
    assert.equal(computeHistoricalSummary([], "5m"), null);

    const candles = makeCandles(15, 100);
    // Add an unfinalized extreme intrabar spike that should be ignored
    candles.push({
      openTime: candles[candles.length - 1]!.closeTime,
      closeTime: candles[candles.length - 1]!.closeTime + 60_000,
      open: 120,
      high: 9999,
      low: 1,
      close: 500,
      volume: 100,
      isFinal: false
    });

    const summary = computeHistoricalSummary(candles, "5m", 6);
    assert.ok(summary);
    assert.equal(summary.barsLoaded, 15);
    assert.equal(summary.interval, "5m");
    assert.equal(summary.periodHigh, 115.5);
    assert.equal(summary.periodLow, 99);
    assert.ok(summary.periodChangePct > 0);
    assert.equal(summary.recentBars.length, 6);
    // Most recent finalized bar first
    assert.ok(summary.recentBars[0]!.openTime > summary.recentBars[1]!.openTime);
  });
});
