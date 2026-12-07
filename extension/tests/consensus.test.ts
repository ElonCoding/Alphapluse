import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_INDICATOR_DEFS,
  buildIndicatorToggleList,
  evaluateIndicatorConsensus,
  isSilverSymbol
} from "../src/engine/consensus.ts";
import { extractFeatures } from "../src/engine/features.ts";
import {
  adx,
  bollingerBands,
  cci,
  cmf,
  ichimoku,
  mfi,
  obvTrend,
  parabolicSar,
  roc,
  silverCorrelation,
  stochastic,
  supertrend,
  vwap,
  williamsR
} from "../src/engine/indicators.ts";
import { predictDirection } from "../src/engine/model.ts";
import { DEFAULT_ENABLED_INDICATORS, type Candle, type CustomIndicatorConfig } from "../src/types/market.ts";

function makeTrendCandles(
  count: number,
  direction: 1 | -1,
  noiseAmp = 0.08
): Candle[] {
  const out: Candle[] = [];
  let price = direction === 1 ? 100 : 250;
  for (let i = 0; i < count; i++) {
    const step = direction * 0.65 + Math.sin(i * 0.6) * noiseAmp;
    const open = price;
    const close = Math.max(1, price + step);
    const high = Math.max(open, close) + 0.35;
    const low = Math.min(open, close) - 0.35;
    out.push({
      openTime: 1_700_000_000_000 + i * 300_000,
      closeTime: 1_700_000_000_000 + (i + 1) * 300_000 - 1,
      open,
      high,
      low,
      close,
      volume: 1000 + i * 25,
      isFinal: true
    });
    price = close;
  }
  return out;
}

describe("extended technical indicators", () => {
  it("computes all popular oscillators, trend, and volume indicators cleanly", () => {
    const up = makeTrendCandles(60, 1);
    const closes = up.map((c) => c.close);

    const bb = bollingerBands(closes, 20, 2);
    assert.ok(bb !== null && bb.upper > bb.middle && bb.middle > bb.lower);

    const st = stochastic(up, 14, 3, 3);
    assert.ok(st !== null && st.k >= 0 && st.k <= 100 && st.d >= 0 && st.d <= 100);

    const dmi = adx(up, 14);
    assert.ok(dmi !== null && dmi.adx >= 0 && dmi.plusDI > dmi.minusDI);

    const cciVal = cci(up, 20);
    assert.ok(cciVal !== null && Number.isFinite(cciVal));

    const wr = williamsR(up, 14);
    assert.ok(wr !== null && wr >= -100 && wr <= 0);

    const mfiVal = mfi(up, 14);
    assert.ok(mfiVal !== null && mfiVal >= 0 && mfiVal <= 100);

    const obv = obvTrend(up, 10);
    assert.ok(obv !== null && obv.bullish === true);

    const vw = vwap(up, 20);
    assert.ok(vw !== null && vw.vwap > 0 && vw.deviationPct > 0);

    const sup = supertrend(up, 10, 3);
    assert.ok(sup !== null && sup.trend === 1);

    const ps = parabolicSar(up);
    assert.ok(ps !== null && ps.trend === 1);

    const ich = ichimoku(up, 9, 26);
    assert.ok(ich !== null && ich.tenkan >= ich.kijun);

    const rocVal = roc(closes, 12);
    assert.ok(rocVal !== null && rocVal > 0);

    const cmfVal = cmf(up, 20);
    assert.ok(cmfVal !== null && cmfVal >= -1 && cmfVal <= 1);
  });

  it("handles silverCorrelation for same-way and inverse (vice versa) assets", () => {
    // Use oscillating returns so covariance is non-zero
    const baseReturns = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? 0.015 : -0.005));
    const buildFromReturns = (rets: number[], start = 100): Candle[] => {
      const arr: Candle[] = [];
      let p = start;
      for (let i = 0; i < rets.length; i++) {
        const open = p;
        const close = open * Math.exp(rets[i]!);
        arr.push({
          openTime: 1_700_000_000_000 + i * 300_000,
          closeTime: 1_700_000_000_000 + (i + 1) * 300_000 - 1,
          open,
          high: Math.max(open, close) * 1.002,
          low: Math.min(open, close) * 0.998,
          close,
          volume: 500,
          isFinal: true
        });
        p = close;
      }
      return arr;
    };

    // Silver rising over last 3 bars
    const silverUpRets = [...baseReturns.slice(0, 27), 0.012, 0.015, 0.018];
    const silverUp = buildFromReturns(silverUpRets, 30);

    // Asset moves SAME way as Silver
    const sameAsset = buildFromReturns(silverUpRets, 100);
    const sameInfo = silverCorrelation(sameAsset, silverUp, 24);
    assert.ok(sameInfo !== null);
    assert.ok(sameInfo.correlation > 0.9);
    assert.equal(sameInfo.alignment, "same");
    assert.equal(sameInfo.vote, "BUY");

    // Asset moves VICE VERSA (inverse) to Silver
    const invAsset = buildFromReturns(
      silverUpRets.map((r) => -r),
      100
    );
    const invInfo = silverCorrelation(invAsset, silverUp, 24);
    assert.ok(invInfo !== null);
    assert.ok(invInfo.correlation < -0.9);
    assert.equal(invInfo.alignment, "inverse");
    assert.equal(invInfo.vote, "SELL");

    // Silver falling over last 3 bars -> inverse asset should vote BUY!
    const silverDownRets = [...baseReturns.slice(0, 27), -0.012, -0.015, -0.018];
    const silverDown = buildFromReturns(silverDownRets, 30);
    const invAssetBuy = buildFromReturns(
      silverDownRets.map((r) => -r),
      100
    );
    const invBuyInfo = silverCorrelation(invAssetBuy, silverDown, 24);
    assert.ok(invBuyInfo !== null);
    assert.equal(invBuyInfo.alignment, "inverse");
    assert.equal(invBuyInfo.vote, "BUY");
  });
});

describe("indicator consensus engine", () => {
  it("uses 15 default popular indicators and produces BUY on strong uptrend, SELL on downtrend", () => {
    assert.equal(DEFAULT_ENABLED_INDICATORS.length, 15);
    assert.ok(BUILTIN_INDICATOR_DEFS.length >= 18);

    const up = makeTrendCandles(60, 1);
    const consUp = evaluateIndicatorConsensus({
      candles: up,
      silverCandles: up,
      symbol: "GC=F"
    });
    assert.ok(consUp !== null);
    assert.equal(consUp.totalCount, 15);
    assert.ok(consUp.buyCount > consUp.sellCount);
    assert.equal(consUp.consensusSignal, "UP");

    const down = makeTrendCandles(60, -1);
    const consDown = evaluateIndicatorConsensus({
      candles: down,
      silverCandles: down,
      symbol: "GC=F"
    });
    assert.ok(consDown !== null);
    assert.equal(consDown.totalCount, 15);
    assert.ok(consDown.sellCount > consDown.buyCount);
    assert.equal(consDown.consensusSignal, "DOWN");
  });

  it("supports unlimited user-added custom indicators and ignores disabled ones", () => {
    const up = makeTrendCandles(60, 1);
    const custom: CustomIndicatorConfig[] = [
      { id: "c1", name: "Fast EMA 5/15", type: "ema_cross", period: 5, slowPeriod: 15, enabled: true },
      { id: "c2", name: "SMA 5/12", type: "sma_cross", period: 5, slowPeriod: 12, enabled: true },
      { id: "c3", name: "RSI 9", type: "rsi", period: 9, enabled: true },
      { id: "c4", name: "ROC 8", type: "roc", period: 8, enabled: true },
      { id: "c5", name: "Disabled", type: "cci", period: 14, enabled: false }
    ];

    const cons = evaluateIndicatorConsensus({
      candles: up,
      enabledIndicators: BUILTIN_INDICATOR_DEFS.map((d) => d.id),
      customIndicators: custom
    });
    assert.ok(cons !== null);
    // 18 built-in + 4 enabled custom = 22
    assert.equal(cons.totalCount, 22);
    assert.ok(cons.indicators.some((i) => i.name === "Fast EMA 5/15"));
    assert.ok(!cons.indicators.some((i) => i.name === "Disabled"));
  });

  it("handles Silver self-symbol and missing Silver feed gracefully", () => {
    const up = makeTrendCandles(60, 1);
    const selfCons = evaluateIndicatorConsensus({
      candles: up,
      symbol: "XAGUSD"
    });
    assert.ok(selfCons !== null);
    assert.equal(selfCons.silverCorrelation?.correlation, 1);

    const noSilverCons = evaluateIndicatorConsensus({
      candles: up,
      silverCandles: null,
      symbol: "BTCUSDT"
    });
    assert.ok(noSilverCons !== null);
    const silverItem = noSilverCons.indicators.find((i) => i.id === "silverCorr");
    assert.equal(silverItem?.vote, "NEUTRAL");
  });

  it("returns null below minimum finalized candles and ignores intrabar candles", () => {
    const short = makeTrendCandles(20, 1);
    assert.equal(evaluateIndicatorConsensus({ candles: short }), null);

    const base = makeTrendCandles(40, 1);
    const baseRes = evaluateIndicatorConsensus({ candles: base });
    const withIntrabar: Candle[] = [
      ...base,
      {
        openTime: base[base.length - 1]!.openTime + 300_000,
        closeTime: base[base.length - 1]!.closeTime + 300_000,
        open: 500,
        high: 999,
        low: 1,
        close: 10,
        volume: 999_999,
        isFinal: false
      }
    ];
    const afterRes = evaluateIndicatorConsensus({ candles: withIntrabar });
    assert.deepEqual(afterRes, baseRes);
  });

  it("integrates indicator consensus into predictDirection to give BUY/SELL guess", () => {
    const up = makeTrendCandles(60, 1);
    const features = extractFeatures(up)!;
    const forecast = predictDirection({
      symbol: "AAPL",
      exchange: "NASDAQ",
      interval: "1h",
      features,
      candles: up,
      silverCandles: up,
      candleCount: up.length,
      lastCandleTime: up[up.length - 1]!.closeTime,
      freshnessMs: 100,
      dataSource: "yahoo_public",
      dataQuality: "healthy"
    });

    assert.equal(forecast.signal, "UP");
    assert.equal(forecast.abstained, false);
    assert.ok(forecast.indicatorConsensus !== null && forecast.indicatorConsensus !== undefined);
    assert.equal(forecast.indicatorConsensus.totalCount, 15);
    assert.ok(forecast.indicatorConsensus.buyCount > forecast.indicatorConsensus.sellCount);
  });

  it("respects empty enabledIndicators array (allows custom-only or zero built-in indicators)", () => {
    const up = makeTrendCandles(60, 1);
    const customOnly = evaluateIndicatorConsensus({
      candles: up,
      enabledIndicators: [],
      customIndicators: [
        { id: "c1", name: "Custom ROC", type: "roc", period: 10, enabled: true }
      ]
    });
    assert.ok(customOnly !== null);
    assert.equal(customOnly.totalCount, 1);
    assert.equal(customOnly.indicators[0]?.id, "c1");

    const none = evaluateIndicatorConsensus({
      candles: up,
      enabledIndicators: [],
      customIndicators: []
    });
    assert.ok(none !== null);
    assert.equal(none.totalCount, 0);
    assert.equal(none.consensusSignal, "NEUTRAL");
  });

  it("votes SELL on CCI (builtin and custom) during strong downtrends when CCI < -100", () => {
    const down = makeTrendCandles(60, -1);
    const cons = evaluateIndicatorConsensus({
      candles: down,
      enabledIndicators: ["cci20"],
      customIndicators: [
        { id: "c_cci", name: "Custom CCI 20", type: "cci", period: 20, enabled: true }
      ]
    });
    assert.ok(cons !== null);
    assert.equal(cons.totalCount, 2);
    assert.equal(cons.indicators[0]?.vote, "SELL");
    assert.equal(cons.indicators[1]?.vote, "SELL");
    assert.equal(cons.consensusSignal, "DOWN");
  });

  it("recognizes TradingView Silver futures tickers (SI1!, SI2!, XAGUSDT) in isSilverSymbol", () => {
    assert.equal(isSilverSymbol("SI1!"), true);
    assert.equal(isSilverSymbol("SI2!"), true);
    assert.equal(isSilverSymbol("XAGUSDT"), true);
    assert.equal(isSilverSymbol("XAGUSD"), true);
    assert.equal(isSilverSymbol("SI=F"), true);
    assert.equal(isSilverSymbol("AAPL"), false);
  });

  it("builds toggle list for all 15 default indicators and reweights consensus when toggled off", () => {
    const up = makeTrendCandles(60, 1);
    const subset = DEFAULT_ENABLED_INDICATORS.slice(0, 10);
    const cons = evaluateIndicatorConsensus({
      candles: up,
      silverCandles: up,
      symbol: "GC=F",
      enabledIndicators: subset
    });
    assert.ok(cons !== null);
    assert.equal(cons.totalCount, 10);
    assert.equal(cons.buyRatio, cons.buyCount / 10);
    assert.equal(cons.sellRatio, cons.sellCount / 10);

    const rows = buildIndicatorToggleList({
      enabledIndicators: subset,
      customIndicators: [
        { id: "c1", name: "My ROC", type: "roc", period: 10, enabled: false }
      ],
      consensus: cons
    });
    // All 15 default indicators + 1 custom indicator remain toggleable
    assert.equal(rows.length, 16);
    assert.equal(rows.filter((r) => !r.isCustom && r.enabled).length, 10);
    assert.equal(rows.filter((r) => !r.isCustom && !r.enabled).length, 5);
    const disabledRow = rows.find((r) => r.id === DEFAULT_ENABLED_INDICATORS[14]);
    assert.ok(disabledRow);
    assert.equal(disabledRow.enabled, false);
    assert.equal(disabledRow.vote, null);
    assert.equal(disabledRow.valueText, null);
    const customRow = rows.find((r) => r.id === "c1");
    assert.ok(customRow);
    assert.equal(customRow.isCustom, true);
    assert.equal(customRow.enabled, false);
  });
});
