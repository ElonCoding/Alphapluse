import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPlainSummary,
  computeSparklineGeometry,
  formatConsensusSummary,
  formatConvictionLabel,
  formatDataSourceLabel,
  formatDriverDisplay,
  formatFreshness,
  formatPercent,
  formatPrice,
  formatQualityLabel,
  formatRegimeLabel,
  formatSignalTitle,
  formatSilverBadge,
  getIndicatorTooltip
} from "../src/engine/presentation.ts";
import type { ForecastResult } from "../src/types/market.ts";

function makeForecast(overrides: Partial<ForecastResult> = {}): ForecastResult {
  return {
    forecastId: "ap_test",
    symbol: "BTCUSDT",
    exchange: "BINANCE",
    interval: "5m",
    signal: "UP",
    confidence: 0.68,
    probabilities: { up: 0.68, down: 0.14, flat: 0.18 },
    expectedReturn: 0.0042,
    volatilityEstimate: 0.0085,
    regime: "steady_uptrend",
    abstained: false,
    abstainReason: null,
    dataSource: "binance_public",
    dataQuality: "healthy",
    candleCount: 120,
    lastCandleTime: 1_700_000_000_000,
    freshnessMs: 250,
    modelName: "alphapulse_linear+knn",
    modelVersion: "0.1.0",
    contributions: [],
    generatedAt: 1_700_000_000_000,
    ...overrides
  };
}

describe("presentation helpers", () => {
  it("formats regimes, data sources, and quality labels into plain language", () => {
    assert.equal(formatRegimeLabel("steady_uptrend").title, "Steady Uptrend");
    assert.equal(formatRegimeLabel("high_vol_chop").mood, "caution");
    assert.equal(formatRegimeLabel("something_else").title, "Warming Up");

    assert.equal(formatDataSourceLabel("binance_public"), "Binance Spot");
    assert.equal(formatDataSourceLabel("yahoo_public"), "Yahoo Finance");
    assert.equal(formatDataSourceLabel("dom_fallback"), "Chart DOM");

    assert.equal(formatQualityLabel("healthy").label, "Live");
    assert.equal(formatQualityLabel("stale").tone, "bad");
  });

  it("formats prices, percentages, freshness, and signal titles cleanly", () => {
    assert.equal(formatPrice(null), "--");
    assert.equal(formatPrice(67420.5), "67,420.50");
    assert.equal(formatPrice(1.23456), "1.2346");
    assert.equal(formatPrice(0.0045123), "0.0045123");
    assert.equal(formatPrice(0.00000842), "0.00000842");

    assert.equal(formatPercent(0.0125, true, 2), "+1.25%");
    assert.equal(formatPercent(-0.005, true, 2), "-0.50%");
    assert.equal(formatPercent(0.0125, false, 2), "1.25%");

    assert.equal(formatFreshness(350), "350ms");
    assert.equal(formatFreshness(4500), "5s");
    assert.equal(formatFreshness(120_000), "2m");

    assert.equal(formatSignalTitle("UP", false), "▲ BUY");
    assert.equal(formatSignalTitle("DOWN", false), "▼ SELL");
    assert.equal(formatSignalTitle("UP", true), "◆ STAY NEUTRAL");
    assert.equal(formatSignalTitle("NEUTRAL", false), "◆ STAY NEUTRAL");

    const consBuy = formatConsensusSummary({
      buyCount: 9,
      sellCount: 3,
      neutralCount: 3,
      totalCount: 15,
      consensusSignal: "UP",
      buyRatio: 0.6,
      sellRatio: 0.2,
      agreementPct: 0.6,
      silverCorrelation: {
        correlation: 0.12,
        alignment: "neutral",
        silverReturn: 0.001,
        vote: "NEUTRAL"
      },
      indicators: []
    });
    assert.equal(consBuy, "9 BUY · 3 SELL (15 active → BUY)");
    assert.doesNotMatch(consBuy, /NEUTRAL/);

    const consStayNeutral = formatConsensusSummary({
      buyCount: 4,
      sellCount: 4,
      neutralCount: 7,
      totalCount: 15,
      consensusSignal: "NEUTRAL",
      buyRatio: 4 / 15,
      sellRatio: 4 / 15,
      agreementPct: 4 / 15,
      silverCorrelation: {
        correlation: 0.85,
        alignment: "same",
        silverReturn: 0.01,
        vote: "BUY"
      },
      indicators: []
    });
    assert.equal(consStayNeutral, "4 BUY · 4 SELL (15 active → STAY NEUTRAL)");

    assert.equal(
      formatSilverBadge({
        buyCount: 0,
        sellCount: 0,
        neutralCount: 1,
        totalCount: 1,
        consensusSignal: "NEUTRAL",
        buyRatio: 0,
        sellRatio: 0,
        agreementPct: 0,
        silverCorrelation: {
          correlation: 0.12,
          alignment: "neutral",
          silverReturn: 0.001,
          vote: "NEUTRAL"
        },
        indicators: []
      }),
      "Silver (+0.12): Uncorrelated"
    );
  });

  it("builds intuitive plain-English summaries for every forecast state", () => {
    const bull = buildPlainSummary(makeForecast({ signal: "UP", confidence: 0.68 }));
    assert.match(bull, /68% chance next bar closes higher/);
    assert.match(bull, /Steady Uptrend/);

    const bear = buildPlainSummary(
      makeForecast({
        signal: "DOWN",
        confidence: 0.64,
        expectedReturn: -0.0035,
        regime: "steady_downtrend"
      })
    );
    assert.match(bear, /64% chance next bar closes lower/);

    const abstain = buildPlainSummary(
      makeForecast({
        signal: "NEUTRAL",
        abstained: true,
        confidence: 0,
        probabilities: { up: 0.41, down: 0.39, flat: 0.2 }
      })
    );
    assert.match(abstain, /No clear edge yet/);

    const stale = buildPlainSummary(makeForecast({ dataQuality: "stale", abstained: true }));
    assert.match(stale, /outdated/);

    const domInsuff = buildPlainSummary(
      makeForecast({
        dataQuality: "insufficient",
        dataSource: "dom_fallback",
        candleCount: 12,
        abstained: true
      })
    );
    assert.match(domInsuff, /12\/30 bars/);
  });

  it("formats feature driver values and overbought/oversold labels", () => {
    const rsiOver = formatDriverDisplay({
      feature: "rsi14",
      label: "RSI (14)",
      impact: "bullish",
      value: 74.23
    });
    assert.equal(rsiOver.valueText, "74.2");
    assert.equal(rsiOver.impactLabel, "OVERBOUGHT");

    const knn = formatDriverDisplay({
      feature: "knnEuclidean",
      label: "kNN Euclidean (k=8)",
      impact: "bearish",
      value: -0.18
    });
    assert.equal(knn.valueText, "-18%");
    assert.equal(knn.impactLabel, "BEARISH");

    const boll = formatDriverDisplay({
      feature: "bollingerZ",
      label: "Bollinger Z-score",
      impact: "neutral",
      value: 0.35
    });
    assert.equal(boll.valueText, "+0.35σ");
    assert.equal(boll.impactLabel, "STAY NEUTRAL");
  });

  it("omits contradictory expectedReturn in buildPlainSummary and formats conviction/tooltips", () => {
    const contradictory = buildPlainSummary(
      makeForecast({
        signal: "UP",
        confidence: 0.62,
        expectedReturn: -0.0025,
        abstained: false
      })
    );
    assert.match(contradictory, /62% chance next bar closes higher/);
    assert.doesNotMatch(contradictory, /est\./);

    assert.equal(formatConvictionLabel(0.74, false), "Strong Edge");
    assert.equal(formatConvictionLabel(0.62, false), "Moderate Edge");
    assert.equal(formatConvictionLabel(0.53, false), "Slight Edge");
    assert.equal(formatConvictionLabel(0.74, true), "No Clear Edge");

    assert.match(getIndicatorTooltip("rsi14"), /overbought/i);
    assert.match(getIndicatorTooltip("unknown_feat"), /Quantitative/i);
  });

  it("computes sparkline geometry including centered flat lines and invalid inputs", () => {
    assert.equal(computeSparklineGeometry([]), null);
    assert.equal(computeSparklineGeometry([100]), null);
    assert.equal(computeSparklineGeometry([Number.NaN, 100]), null);

    const flat = computeSparklineGeometry([100, 100, 100, 100], 128, 28);
    assert.ok(flat);
    assert.equal(flat.lastY, 14);
    assert.equal(flat.changePct, 0);

    const rising = computeSparklineGeometry([100, 105, 110], 128, 28, 2, 3);
    assert.ok(rising);
    assert.equal(rising.lastY, 3);
    assert.ok(Math.abs(rising.changePct - 0.1) < 1e-9);
  });
});
