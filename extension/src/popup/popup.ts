import { buildIndicatorToggleList } from "../engine/consensus.ts";
import {
  buildOriginPattern,
  detectPlatformFromUrl,
  normalizeCustomDomain,
  SUPPORTED_PLATFORMS
} from "../engine/platforms.ts";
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
} from "../engine/presentation.ts";
import {
  getTradingProfile,
  SUPPORTED_TIMEFRAMES,
  TRADING_PROFILES,
  TRADING_STYLE_ORDER
} from "../engine/tradingProfile.ts";
import {
  DEFAULT_ENABLED_INDICATORS,
  DEFAULT_SETTINGS,
  type ChartContext,
  type CustomIndicatorConfig,
  type DirectionSignal,
  type ExtensionSettings,
  type ForecastResult,
  type RecordedReading,
  type TimeframeMode,
  type TradingStyle
} from "../types/market.ts";

const statusDotEl = document.getElementById("status-dot")!;
const profilePillEl = document.getElementById("profile-pill")!;
const setupSectionEl = document.getElementById("setup-section")!;
const statusSectionEl = document.getElementById("status-section")!;
const toggleTechBtn = document.getElementById("toggle-tech")!;
const refreshBtn = document.getElementById("refresh-btn") as HTMLButtonElement;
const chartMetaEl = document.getElementById("chart-meta")!;
const priceTextEl = document.getElementById("price-text")!;
const signalBoxEl = document.getElementById("signal-box")!;
const signalTextEl = document.getElementById("signal-text")!;
const confidenceTextEl = document.getElementById("confidence-text")!;
const regimePillEl = document.getElementById("regime-pill")!;
const summaryTextEl = document.getElementById("summary-text")!;
const probUpBarEl = document.getElementById("prob-up-bar")!;
const probFlatBarEl = document.getElementById("prob-flat-bar")!;
const probDownBarEl = document.getElementById("prob-down-bar")!;
const probTextEl = document.getElementById("prob-text")!;
const pulseStripEl = document.getElementById("pulse-strip")!;
const sparkWrapEl = document.getElementById("spark-wrap")!;
const estMoveValEl = document.getElementById("est-move-val")!;
const volValEl = document.getElementById("vol-val")!;
const consensusBoxEl = document.getElementById("consensus-box")!;
const driversBoxEl = document.getElementById("drivers-box")!;
const historyBoxEl = document.getElementById("history-box")!;
const techBoxEl = document.getElementById("tech-box")!;
const sourceTextEl = document.getElementById("source-text")!;
const toggleOverlayEl = document.getElementById("toggle-overlay") as HTMLInputElement;
const platformLaunchSelectEl = document.getElementById("platform-launch-select") as HTMLSelectElement;
const openPlatformBtn = document.getElementById("open-platform")!;
const openOptionsBtn = document.getElementById("open-options")!;
const customSiteBarEl = document.getElementById("custom-site-bar")!;
const customSiteLabelEl = document.getElementById("custom-site-label")!;
const enableCustomSiteBtn = document.getElementById("enable-custom-site-btn") as HTMLButtonElement;

let currentContext: ChartContext | null = null;
let currentForecast: ForecastResult | null = null;
let currentRecordings: RecordedReading[] = [];
let showTech = false;
let setupOpen = false;
let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let draftStyle: TradingStyle = "intraday";
let draftTf = "15m";
let draftTfMode: TimeframeMode = "chart_sync";
let currentEnabledIndicators: string[] = [...DEFAULT_ENABLED_INDICATORS];
let currentCustomIndicators: CustomIndicatorConfig[] = [];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buildSparklineSvg(closes: number[], signal: DirectionSignal, abstained: boolean): SVGSVGElement | null {
  const geom = computeSparklineGeometry(closes, 140, 28, 2, 3);
  if (!geom) return null;

  const strokeColor =
    abstained || signal === "NEUTRAL"
      ? "#38bdf8"
      : signal === "UP"
      ? "#10b981"
      : "#f43f5e";
  const fillColor =
    abstained || signal === "NEUTRAL"
      ? "rgba(56, 189, 248, 0.14)"
      : signal === "UP"
      ? "rgba(16, 185, 129, 0.16)"
      : "rgba(244, 63, 94, 0.16)";

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${geom.width} ${geom.height}`);
  svg.setAttribute("class", "sparkline-svg");
  svg.setAttribute("aria-hidden", "true");

  const area = document.createElementNS(svgNS, "path");
  area.setAttribute("d", geom.areaPath);
  area.setAttribute("fill", fillColor);

  const polyline = document.createElementNS(svgNS, "polyline");
  polyline.setAttribute("points", geom.pointsAttr);
  polyline.setAttribute("fill", "none");
  polyline.setAttribute("stroke", strokeColor);
  polyline.setAttribute("stroke-width", "1.75");
  polyline.setAttribute("stroke-linecap", "round");
  polyline.setAttribute("stroke-linejoin", "round");

  const dot = document.createElementNS(svgNS, "circle");
  dot.setAttribute("cx", geom.lastX.toFixed(1));
  dot.setAttribute("cy", geom.lastY.toFixed(1));
  dot.setAttribute("r", "2.4");
  dot.setAttribute("fill", strokeColor);

  svg.append(area, polyline, dot);
  return svg;
}

function renderState(context: ChartContext | null, forecast: ForecastResult | null): void {
  currentContext = context;
  currentForecast = forecast;

  if (context) {
    const tf = forecast?.interval ?? context.interval;
    const plat = context.platformName && context.platformName !== "Chart" ? ` · ${context.platformName}` : "";
    chartMetaEl.textContent = `${context.symbol} · ${tf} (${context.exchange})${plat}`;
  } else if (forecast) {
    const plat = forecast.platformName && forecast.platformName !== "Chart" ? ` · ${forecast.platformName}` : "";
    chartMetaEl.textContent = `${forecast.symbol} · ${forecast.interval} (${forecast.exchange})${plat}`;
  } else {
    chartMetaEl.textContent = "Open any trading platform chart to auto-detect.";
  }

  const livePrice = context?.lastPrice ?? forecast?.liveChartPrice ?? forecast?.priceContext?.currentClose ?? null;
  priceTextEl.textContent = formatPrice(livePrice);

  if (!forecast) {
    statusDotEl.className = "dot dot-idle";
    signalBoxEl.className = "signal-box signal-box-neutral";
    signalTextEl.textContent = "--";
    signalTextEl.className = "signal-neutral";
    confidenceTextEl.textContent = "--";
    regimePillEl.textContent = "Waiting";
    regimePillEl.className = "regime-pill mood-neutral";
    summaryTextEl.textContent = "Open any trading platform (TradingView, Binomo, Binance, Bybit, brokers, DEXs) or click Show Overlay Here to analyze.";
    probUpBarEl.style.width = "33%";
    probFlatBarEl.style.width = "34%";
    probDownBarEl.style.width = "33%";
    probTextEl.replaceChildren(
      el("span", "lbl-up", "↑ Up --"),
      el("span", "lbl-flat", "→ Flat --"),
      el("span", "lbl-down", "↓ Down --")
    );
    pulseStripEl.classList.add("hidden");
    consensusBoxEl.classList.add("hidden");
    driversBoxEl.classList.add("hidden");
    techBoxEl.classList.add("hidden");
    sourceTextEl.textContent = "Source: waiting";
    return;
  }

  const qInfo = formatQualityLabel(forecast.dataQuality);
  statusDotEl.className = `dot dot-${qInfo.tone}`;

  signalBoxEl.className =
    forecast.abstained || forecast.signal === "NEUTRAL"
      ? "signal-box signal-box-neutral"
      : forecast.signal === "UP"
      ? "signal-box signal-box-up"
      : "signal-box signal-box-down";

  signalTextEl.textContent = formatSignalTitle(forecast.signal, forecast.abstained);
  signalTextEl.className =
    forecast.abstained || forecast.signal === "NEUTRAL"
      ? "signal-neutral"
      : forecast.signal === "UP"
      ? "signal-up"
      : "signal-down";

  const convictionText = formatConvictionLabel(forecast.confidence, forecast.abstained);
  confidenceTextEl.textContent = forecast.abstained
    ? convictionText
    : `${(forecast.confidence * 100).toFixed(0)}% conf · ${convictionText}`;
  const regimeInfo = formatRegimeLabel(forecast.regime);
  regimePillEl.textContent = regimeInfo.title;
  regimePillEl.className = `regime-pill mood-${regimeInfo.mood}`;
  regimePillEl.title = regimeInfo.hint;
  const horizonPrefix = forecast.horizonLabel ? `[${forecast.horizonLabel}] ` : "";
  summaryTextEl.textContent = `${horizonPrefix}${buildPlainSummary(forecast)}`;

  probUpBarEl.style.width = `${(forecast.probabilities.up * 100).toFixed(1)}%`;
  probFlatBarEl.style.width = `${(forecast.probabilities.flat * 100).toFixed(1)}%`;
  probDownBarEl.style.width = `${(forecast.probabilities.down * 100).toFixed(1)}%`;

  probTextEl.replaceChildren(
    el("span", "lbl-up", `↑ Up ${(forecast.probabilities.up * 100).toFixed(0)}%`),
    el("span", "lbl-flat", `→ Flat ${(forecast.probabilities.flat * 100).toFixed(0)}%`),
    el("span", "lbl-down", `↓ Down ${(forecast.probabilities.down * 100).toFixed(0)}%`)
  );

  // Sparkline + Est. Move / Volatility
  sparkWrapEl.replaceChildren();
  if (forecast.priceContext?.recentCloses.length || forecast.volatilityEstimate > 0) {
    pulseStripEl.classList.remove("hidden");
    const svg = forecast.priceContext?.recentCloses
      ? buildSparklineSvg(forecast.priceContext.recentCloses, forecast.signal, forecast.abstained)
      : null;
    if (svg) {
      sparkWrapEl.appendChild(svg);
    } else {
      sparkWrapEl.appendChild(el("span", "muted-xs", "No chart history"));
    }
    estMoveValEl.textContent = formatPercent(forecast.expectedReturn, true, 2);
    estMoveValEl.className =
      forecast.expectedReturn > 0.00005
        ? "qm-val lbl-up"
        : forecast.expectedReturn < -0.00005
        ? "qm-val lbl-down"
        : "qm-val";
    volValEl.textContent = formatPercent(forecast.volatilityEstimate, false, 2);
  } else {
    pulseStripEl.classList.add("hidden");
  }

  // Indicator Consensus & Silver Correlation
  consensusBoxEl.replaceChildren();
  if (forecast.indicatorConsensus) {
    const ic = forecast.indicatorConsensus;
    consensusBoxEl.classList.remove("hidden");
    const row = el("div", "consensus-row consensus-clickable");
    row.title = "Click to toggle individual indicators";
    row.addEventListener("click", () => {
      void setTechExpanded(!showTech);
    });
    row.append(
      el("span", "consensus-title", `Indicators (${ic.totalCount})`),
      el("span", "consensus-counts", `${ic.buyCount} BUY · ${ic.sellCount} SELL`)
    );
    consensusBoxEl.appendChild(row);
    const silverText = formatSilverBadge(ic);
    if (silverText) {
      const sc = ic.silverCorrelation!;
      const pillCls =
        sc.vote === "BUY" ? "silver-pill pill-bull" : sc.vote === "SELL" ? "silver-pill pill-bear" : "silver-pill pill-neut";
      consensusBoxEl.appendChild(el("div", pillCls, silverText));
    }
  } else {
    consensusBoxEl.classList.add("hidden");
  }

  // Top drivers
  driversBoxEl.replaceChildren();
  if (forecast.contributions.length > 0) {
    driversBoxEl.classList.remove("hidden");
    for (const c of forecast.contributions) {
      const d = formatDriverDisplay(c);
      const row = el("div", "driver-row");
      row.title = getIndicatorTooltip(c.feature);
      const right = el("div", "driver-right");
      const pillCls =
        d.impact === "bullish" ? "pill-bull" : d.impact === "bearish" ? "pill-bear" : "pill-neut";
      right.append(
        el("span", "driver-val", d.valueText),
        el("span", `driver-pill ${pillCls}`, d.impactLabel)
      );
      row.append(el("span", "driver-name", d.label), right);
      driversBoxEl.appendChild(row);
    }
  } else {
    driversBoxEl.classList.add("hidden");
  }

  // Technical metrics
  techBoxEl.replaceChildren();
  if (showTech) {
    techBoxEl.classList.remove("hidden");

    if (forecast.modelBreakdown) {
      const mb = forecast.modelBreakdown;
      const ensCard = el("div", "tech-card");
      const linRow = el("div", "tech-line");
      linRow.append(
        el("span", "tech-k", "Linear Softmax"),
        el(
          "span",
          "tech-v",
          `↑${(mb.linear.up * 100).toFixed(0)}% · →${(mb.linear.flat * 100).toFixed(0)}% · ↓${(mb.linear.down * 100).toFixed(0)}%`
        )
      );
      ensCard.appendChild(linRow);

      if (mb.knn) {
        const knnRow = el("div", "tech-line");
        knnRow.append(
          el("span", "tech-k", `kNN (k=${mb.knn.neighborCount}, d=${mb.knn.meanDistance.toFixed(2)})`),
          el(
            "span",
            "tech-v",
            `↑${(mb.knn.up * 100).toFixed(0)}% · →${(mb.knn.flat * 100).toFixed(0)}% · ↓${(mb.knn.down * 100).toFixed(0)}%`
          )
        );
        ensCard.appendChild(knnRow);
      }
      techBoxEl.appendChild(ensCard);
    }

    if (forecast.priceContext) {
      const pc = forecast.priceContext;
      const rangeCard = el("div", "tech-card");
      const rangeHdr = el("div", "tech-line");
      rangeHdr.append(
        el("span", "tech-k", "20-Bar Range"),
        el("span", "tech-v", `${Math.round(pc.rangePosition * 100)}% pos`)
      );
      const track = el("div", "range-track");
      const fill = el("div", "range-fill");
      fill.style.width = `${(pc.rangePosition * 100).toFixed(1)}%`;
      const thumb = el("div", "range-thumb");
      thumb.style.left = `${(pc.rangePosition * 100).toFixed(1)}%`;
      track.append(fill, thumb);
      const bounds = el("div", "range-bounds");
      bounds.append(
        el("span", undefined, `L: ${formatPrice(pc.low20)}`),
        el("span", undefined, `H: ${formatPrice(pc.high20)}`)
      );
      rangeCard.append(rangeHdr, track, bounds);
      techBoxEl.appendChild(rangeCard);
    }

    if (forecast.features) {
      const f = forecast.features;
      const grid = el("div", "tech-grid");
      const cells: Array<[string, string, string]> = [
        ["RSI (14)", f.rsi14.toFixed(1), "rsi14"],
        ["EMA 9/21", formatPercent(f.emaFastSlowSpread, true, 2), "emaFastSlowSpread"],
        ["MACD Hist", f.macdHistogram.toFixed(4), "macdHistogram"],
        ["Boll Z", `${f.bollingerZ >= 0 ? "+" : ""}${f.bollingerZ.toFixed(2)}σ`, "bollingerZ"],
        ["ATR (14)", formatPercent(f.atrNormalized, false, 2), "atrNormalized"],
        ["Realized Vol", formatPercent(f.realizedVol12, false, 2), "realizedVol12"],
        ["Vol Z (20)", `${f.volumeZ20 >= 0 ? "+" : ""}${f.volumeZ20.toFixed(2)}σ`, "volumeZ20"],
        ["Ret 1-bar", formatPercent(f.logReturn1, true, 2), "logReturn1"],
        ["Ret 3-bar", formatPercent(f.logReturn3, true, 2), "logReturn3"],
        ["Ret 6-bar", formatPercent(f.logReturn6, true, 2), "logReturn6"]
      ];
      for (const [k, v, key] of cells) {
        const cell = el("div", "tech-cell");
        cell.title = getIndicatorTooltip(key);
        cell.append(el("span", "tech-k", k), el("span", "tech-v", v));
        grid.appendChild(cell);
      }
      techBoxEl.appendChild(grid);
    }

    const toggleRows = buildIndicatorToggleList({
      enabledIndicators: currentEnabledIndicators,
      customIndicators: currentCustomIndicators,
      consensus: forecast.indicatorConsensus ?? null
    });
    if (toggleRows.length > 0) {
      const ic = forecast.indicatorConsensus ?? null;
      const hdrText = ic ? `Indicator Votes (${formatConsensusSummary(ic)})` : "Indicators";
      techBoxEl.appendChild(el("div", "votes-hdr", hdrText));
      const votesList = el("div", "votes-list");
      for (const ind of toggleRows) {
        const row = el("div", ind.enabled ? "driver-row ind-toggle-row" : "driver-row ind-toggle-row ind-disabled");
        row.title = ind.reason ? `${ind.category}: ${ind.reason}` : ind.description;

        const left = el("label", "ind-toggle-label");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "ind-checkbox";
        cb.checked = ind.enabled;
        cb.addEventListener("change", () => {
          void toggleIndicatorFromPopup(ind.id, cb.checked, ind.isCustom);
        });
        left.append(cb, el("span", "driver-name", ind.name));

        const right = el("div", "driver-right");
        if (!ind.enabled) {
          right.append(el("span", "driver-val", "OFF"));
        } else {
          if (ind.valueText) {
            right.append(el("span", "driver-val", ind.valueText));
          }
          if (ind.vote === "BUY") {
            right.append(el("span", "driver-pill pill-bull", "BUY"));
          } else if (ind.vote === "SELL") {
            right.append(el("span", "driver-pill pill-bear", "SELL"));
          }
        }

        if (ind.isCustom) {
          const rmBtn = el("button", "ind-remove-btn", "×");
          rmBtn.type = "button";
          rmBtn.title = "Remove custom indicator";
          rmBtn.addEventListener("click", () => {
            void removeCustomIndicatorFromPopup(ind.id);
          });
          right.appendChild(rmBtn);
        }

        row.append(left, right);
        votesList.appendChild(row);
      }
      techBoxEl.appendChild(votesList);
    }
  } else {
    techBoxEl.classList.add("hidden");
  }

  sourceTextEl.textContent = `${formatDataSourceLabel(forecast.dataSource)} · ${qInfo.label} · ${forecast.candleCount} bars (${formatFreshness(forecast.freshnessMs)}) · v${forecast.modelVersion}`;
}

async function refreshPopupFromActiveTab(): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
      const res = (await chrome.tabs.sendMessage(tab.id, { type: "REFRESH_CHART" })) as {
        context?: ChartContext | null;
        forecast?: ForecastResult | null;
      };
      if (res) {
        const storedRec = await chrome.storage.local.get(["signalRecordings"]);
        currentRecordings = Array.isArray(storedRec.signalRecordings)
          ? (storedRec.signalRecordings as RecordedReading[])
          : currentRecordings;
        renderState(res.context ?? null, res.forecast ?? null);
        renderHistoryBox(res.forecast ?? null);
      }
    }
  } catch {
    // Ignore if active tab does not host the content script
  }
}

async function toggleIndicatorFromPopup(
  id: string,
  enabled: boolean,
  isCustom: boolean
): Promise<void> {
  const stored = await chrome.storage.local.get(["settings"]);
  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  if (isCustom) {
    settings.customIndicators = (settings.customIndicators ?? []).map((c) =>
      c.id === id ? { ...c, enabled } : c
    );
  } else {
    const current = new Set(
      Array.isArray(settings.enabledIndicators)
        ? settings.enabledIndicators
        : DEFAULT_ENABLED_INDICATORS
    );
    if (enabled) current.add(id);
    else current.delete(id);
    settings.enabledIndicators = Array.from(current);
  }
  currentEnabledIndicators = settings.enabledIndicators ?? [...DEFAULT_ENABLED_INDICATORS];
  currentCustomIndicators = settings.customIndicators ?? [];
  await chrome.storage.local.set({ settings });
  renderState(currentContext, currentForecast);
  await refreshPopupFromActiveTab();
}

async function removeCustomIndicatorFromPopup(id: string): Promise<void> {
  const stored = await chrome.storage.local.get(["settings"]);
  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  settings.customIndicators = (settings.customIndicators ?? []).filter((c) => c.id !== id);
  currentCustomIndicators = settings.customIndicators;
  await chrome.storage.local.set({ settings });
  renderState(currentContext, currentForecast);
  await refreshPopupFromActiveTab();
}

function updateProfilePill(): void {
  if (!currentSettings.tradingProfileConfirmed) {
    profilePillEl.textContent = "SETUP ▾";
    profilePillEl.classList.add("unconfirmed");
    return;
  }
  profilePillEl.classList.remove("unconfirmed");
  const preset = getTradingProfile(currentSettings.tradingStyle);
  const tfLabel =
    currentSettings.timeframeMode === "locked"
      ? currentSettings.preferredTimeframe ?? preset.defaultTimeframe
      : "SYNC";
  profilePillEl.textContent = `${preset.shortTag} · ${tfLabel} ▾`;
}

function renderPopupSetup(): void {
  const needsSetup = !currentSettings.tradingProfileConfirmed || setupOpen;
  if (!needsSetup) {
    setupSectionEl.classList.add("hidden");
    statusSectionEl.classList.remove("hidden");
    return;
  }

  setupSectionEl.classList.remove("hidden");
  statusSectionEl.classList.add("hidden");
  setupSectionEl.replaceChildren();

  setupSectionEl.append(
    el("div", "setup-title", "Configure Your Trading Pulse"),
    el(
      "div",
      "setup-sub",
      "Choose your trading type & timeframe so readings, recordings, and historical data match your strategy."
    ),
    el("div", "setup-lbl", "1. Trading Type")
  );

  const styleGrid = el("div", "setup-style-grid");
  for (const styleKey of TRADING_STYLE_ORDER) {
    const preset = TRADING_PROFILES[styleKey];
    const btn = el(
      "button",
      draftStyle === styleKey ? "setup-style-btn active" : "setup-style-btn"
    );
    btn.type = "button";
    btn.append(
      el("span", "setup-style-name", preset.label),
      el("span", "setup-style-range", preset.recommendedTimeframes.slice(0, 3).join(" / "))
    );
    btn.addEventListener("click", () => {
      draftStyle = styleKey;
      if (!preset.recommendedTimeframes.includes(draftTf)) {
        draftTf = preset.defaultTimeframe;
      }
      renderPopupSetup();
    });
    styleGrid.appendChild(btn);
  }
  setupSectionEl.appendChild(styleGrid);

  const activePreset = TRADING_PROFILES[draftStyle];
  setupSectionEl.appendChild(el("div", "setup-lbl", "2. Timeframe"));
  const tfGrid = el("div", "setup-tf-grid");

  const syncBtn = el(
    "button",
    draftTfMode === "chart_sync" ? "setup-tf-btn active" : "setup-tf-btn",
    "Sync Chart"
  );
  syncBtn.type = "button";
  syncBtn.addEventListener("click", () => {
    draftTfMode = "chart_sync";
    renderPopupSetup();
  });
  tfGrid.appendChild(syncBtn);

  for (const tf of SUPPORTED_TIMEFRAMES) {
    const isRec = activePreset.recommendedTimeframes.includes(tf);
    const isSel = draftTfMode === "locked" && draftTf === tf;
    const cls = isSel ? "setup-tf-btn active" : isRec ? "setup-tf-btn rec" : "setup-tf-btn";
    const btn = el("button", cls, tf);
    btn.type = "button";
    btn.addEventListener("click", () => {
      draftTfMode = "locked";
      draftTf = tf;
      renderPopupSetup();
    });
    tfGrid.appendChild(btn);
  }
  setupSectionEl.appendChild(tfGrid);

  setupSectionEl.appendChild(
    el("div", "setup-hint", `${activePreset.label}: ${activePreset.description} (${activePreset.riskNote}).`)
  );

  const actions = el("div", "setup-actions");
  const cta = el("button", "btn btn-primary", "Activate AlphaPulse →");
  cta.type = "button";
  cta.addEventListener("click", async () => {
    const stored = await chrome.storage.local.get(["settings"]);
    const next: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored.settings ?? {}),
      tradingStyle: draftStyle,
      preferredTimeframe: draftTf,
      timeframeMode: draftTfMode,
      tradingProfileConfirmed: true
    };
    currentSettings = next;
    setupOpen = false;
    await chrome.storage.local.set({ settings: next });
    updateProfilePill();
    renderPopupSetup();
    await refreshPopupFromActiveTab();
  });
  actions.appendChild(cta);

  if (currentSettings.tradingProfileConfirmed) {
    const cancel = el("button", "btn", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", () => {
      setupOpen = false;
      renderPopupSetup();
    });
    actions.appendChild(cancel);
  }
  setupSectionEl.appendChild(actions);
}

function renderHistoryBox(forecast: ForecastResult | null): void {
  const hs = forecast?.historicalSummary ?? null;
  if (!hs && currentRecordings.length === 0) {
    historyBoxEl.classList.add("hidden");
    historyBoxEl.replaceChildren();
    return;
  }

  historyBoxEl.classList.remove("hidden");
  historyBoxEl.replaceChildren();

  const hdr = el("div", "hist-hdr");
  hdr.append(
    el("span", "section-title", `History & Recordings (${currentRecordings.length})`),
    (() => {
      const wrap = el("div", "hist-actions");
      if (forecast) {
        const recBtn = el("button", "mini-btn", "+ Record");
        recBtn.type = "button";
        recBtn.addEventListener("click", async () => {
          const res = (await chrome.runtime.sendMessage({
            type: "RECORD_NOW",
            payload: forecast
          })) as { recordings?: RecordedReading[] } | undefined;
          if (Array.isArray(res?.recordings)) {
            currentRecordings = res.recordings;
            renderHistoryBox(currentForecast);
          }
        });
        wrap.appendChild(recBtn);
      }
      if (currentRecordings.length > 0) {
        const clrBtn = el("button", "mini-btn mini-danger", "Clear");
        clrBtn.type = "button";
        clrBtn.addEventListener("click", async () => {
          await chrome.runtime.sendMessage({ type: "CLEAR_RECORDINGS" });
          currentRecordings = [];
          renderHistoryBox(currentForecast);
        });
        wrap.appendChild(clrBtn);
      }
      return wrap;
    })()
  );
  historyBoxEl.appendChild(hdr);

  if (hs) {
    const summaryLine = el(
      "div",
      "hist-pulse-line",
      `${hs.interval} · ${hs.barsLoaded} bars · H ${formatPrice(hs.periodHigh)} / L ${formatPrice(hs.periodLow)} (${formatPercent(hs.periodChangePct, true, 2)})`
    );
    historyBoxEl.appendChild(summaryLine);
  }

  if (currentRecordings.length > 0) {
    const list = el("div", "rec-list");
    for (const r of currentRecordings.slice(0, 6)) {
      const row = el("div", "rec-row");
      const t = new Date(r.recordedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
      });
      const badgeCls =
        r.abstained || r.signal === "NEUTRAL"
          ? "driver-pill pill-neut"
          : r.signal === "UP"
          ? "driver-pill pill-bull"
          : "driver-pill pill-bear";
      const badgeTxt =
        r.abstained || r.signal === "NEUTRAL"
          ? "WAIT"
          : r.signal === "UP"
          ? "BUY"
          : "SELL";
      const preset = getTradingProfile(r.tradingStyle);
      row.append(
        el("span", "rec-meta", `${t} · ${r.symbol} ${r.interval} (${preset.shortTag})`),
        el("span", "rec-price", formatPrice(r.price)),
        el("span", badgeCls, badgeTxt)
      );
      list.appendChild(row);
    }
    historyBoxEl.appendChild(list);
  }
}

profilePillEl.addEventListener("click", () => {
  draftStyle = currentSettings.tradingStyle ?? "intraday";
  draftTf = currentSettings.preferredTimeframe ?? "15m";
  draftTfMode = currentSettings.timeframeMode ?? "chart_sync";
  setupOpen = !setupOpen;
  renderPopupSetup();
});

async function init(): Promise<void> {
  const stored = await chrome.storage.local.get([
    "settings",
    "lastForecast",
    "lastContext",
    "signalRecordings"
  ]);
  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  currentSettings = settings;
  draftStyle = settings.tradingStyle ?? "intraday";
  draftTf = settings.preferredTimeframe ?? "15m";
  draftTfMode = settings.timeframeMode ?? "chart_sync";
  currentRecordings = Array.isArray(stored.signalRecordings)
    ? (stored.signalRecordings as RecordedReading[])
    : [];

  toggleOverlayEl.checked = settings.overlayEnabled;
  showTech = Boolean(settings.showTechnicalDetails);
  toggleTechBtn.classList.toggle("active", showTech);
  currentEnabledIndicators = Array.isArray(settings.enabledIndicators)
    ? settings.enabledIndicators
    : [...DEFAULT_ENABLED_INDICATORS];
  currentCustomIndicators = settings.customIndicators ?? [];

  updateProfilePill();
  renderPopupSetup();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
    try {
      const res = (await chrome.tabs.sendMessage(tab.id, { type: "GET_ACTIVE_STATE" })) as {
        context?: ChartContext | null;
        forecast?: ForecastResult | null;
      };
      if (res) {
        renderState(res.context ?? null, res.forecast ?? null);
        renderHistoryBox(res.forecast ?? null);
        updateCustomSiteBar(tab.url);
        return;
      }
    } catch {
      // Unlisted trading platform: try on-demand injection via activeTab + scripting
      const injected = await ensureContentScriptInjected(tab.id);
      if (injected) {
        try {
          const res = (await chrome.tabs.sendMessage(tab.id, { type: "REFRESH_CHART" })) as {
            context?: ChartContext | null;
            forecast?: ForecastResult | null;
          };
          if (res) {
            renderState(res.context ?? null, res.forecast ?? null);
            renderHistoryBox(res.forecast ?? null);
            updateCustomSiteBar(tab.url);
            return;
          }
        } catch {
          // Fall back to storage
        }
      }
    }
  }

  const lastFc = (stored.lastForecast as ForecastResult | undefined) ?? null;
  renderState((stored.lastContext as ChartContext | undefined) ?? null, lastFc);
  renderHistoryBox(lastFc);
  updateCustomSiteBar(tab?.url);
}

async function ensureContentScriptInjected(tabId: number): Promise<boolean> {
  if (!chrome.scripting?.executeScript) return false;
  try {
    await chrome.scripting
      .insertCSS({ target: { tabId }, files: ["content/overlay.css"] })
      .catch(() => undefined);
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content/index.js"] });
    return true;
  } catch {
    return false;
  }
}

function updateCustomSiteBar(tabUrl?: string): void {
  if (!tabUrl || !/^https?:\/\//i.test(tabUrl)) {
    customSiteBarEl.classList.add("hidden");
    return;
  }
  const knownPlatform = detectPlatformFromUrl(tabUrl);
  if (knownPlatform) {
    if (currentContext && currentSettings.overlayEnabled) {
      customSiteBarEl.classList.add("hidden");
      return;
    }
    const host = normalizeCustomDomain(tabUrl);
    customSiteLabelEl.textContent = `Platform: ${knownPlatform.name}`;
    enableCustomSiteBtn.dataset.host = host ?? "";
    enableCustomSiteBtn.dataset.known = "1";
    customSiteBarEl.classList.remove("hidden");
    return;
  }
  const host = normalizeCustomDomain(tabUrl);
  if (!host) {
    customSiteBarEl.classList.add("hidden");
    return;
  }
  const customList = currentSettings.customPlatformDomains ?? [];
  if (customList.includes(host) && currentContext && currentSettings.overlayEnabled) {
    customSiteBarEl.classList.add("hidden");
    return;
  }
  customSiteLabelEl.textContent = `Site: ${host}`;
  enableCustomSiteBtn.dataset.host = host;
  enableCustomSiteBtn.dataset.known = "";
  customSiteBarEl.classList.remove("hidden");
}

enableCustomSiteBtn.addEventListener("click", async () => {
  const host = enableCustomSiteBtn.dataset.host;
  const isKnown = enableCustomSiteBtn.dataset.known === "1";
  if (!isKnown && host) {
    const pattern = buildOriginPattern(host);
    let granted = false;
    try {
      granted = await chrome.permissions.contains({ origins: [pattern] });
      if (!granted) {
        granted = await chrome.permissions.request({ origins: [pattern] });
      }
    } catch {
      granted = true;
    }
    if (!granted) return;

    const stored = await chrome.storage.local.get(["settings"]);
    const nextSettings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
    const existing = Array.isArray(nextSettings.customPlatformDomains)
      ? nextSettings.customPlatformDomains
      : [];
    if (!existing.includes(host)) {
      nextSettings.customPlatformDomains = [...existing, host];
    }
    nextSettings.overlayEnabled = true;
    await chrome.storage.local.set({ settings: nextSettings });
    currentSettings = nextSettings;
    toggleOverlayEl.checked = true;
  } else {
    const stored = await chrome.storage.local.get(["settings"]);
    const nextSettings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
    if (!nextSettings.overlayEnabled) {
      nextSettings.overlayEnabled = true;
      await chrome.storage.local.set({ settings: nextSettings });
      currentSettings = nextSettings;
      toggleOverlayEl.checked = true;
    }
  }
  customSiteBarEl.classList.add("hidden");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: "FORCE_SHOW_OVERLAY" });
    } catch {
      await ensureContentScriptInjected(tab.id);
      await chrome.tabs.sendMessage(tab.id, { type: "FORCE_SHOW_OVERLAY" }).catch(() => undefined);
    }
    await refreshPopupFromActiveTab();
  }
});

refreshBtn.addEventListener("click", async () => {
  refreshBtn.classList.add("spinning");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
      const res = (await chrome.tabs.sendMessage(tab.id, { type: "REFRESH_CHART" })) as {
        context?: ChartContext | null;
        forecast?: ForecastResult | null;
      };
      if (res) {
        const storedRec = await chrome.storage.local.get(["signalRecordings"]);
        currentRecordings = Array.isArray(storedRec.signalRecordings)
          ? (storedRec.signalRecordings as RecordedReading[])
          : currentRecordings;
        renderState(res.context ?? null, res.forecast ?? null);
        renderHistoryBox(res.forecast ?? null);
      }
    }
  } catch {
    // Ignore if active tab does not host the content script
  } finally {
    refreshBtn.classList.remove("spinning");
  }
});

async function setTechExpanded(next: boolean): Promise<void> {
  showTech = next;
  toggleTechBtn.classList.toggle("active", showTech);
  const stored = await chrome.storage.local.get(["settings"]);
  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  settings.showTechnicalDetails = showTech;
  await chrome.storage.local.set({ settings });
  renderState(currentContext, currentForecast);
}

toggleTechBtn.addEventListener("click", async () => {
  await setTechExpanded(!showTech);
});

toggleOverlayEl.addEventListener("change", async () => {
  const stored = await chrome.storage.local.get(["settings"]);
  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  settings.overlayEnabled = toggleOverlayEl.checked;
  await chrome.storage.local.set({ settings });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, {
      type: "TOGGLE_OVERLAY",
      enabled: settings.overlayEnabled
    }).catch(() => undefined);
  }
});

function populatePlatformLauncher(): void {
  platformLaunchSelectEl.replaceChildren();
  for (const p of SUPPORTED_PLATFORMS) {
    const opt = document.createElement("option");
    opt.value = p.defaultUrl;
    opt.textContent = `${p.name} (${p.category})`;
    platformLaunchSelectEl.appendChild(opt);
  }
}

populatePlatformLauncher();

openPlatformBtn.addEventListener("click", () => {
  const targetUrl = platformLaunchSelectEl.value || SUPPORTED_PLATFORMS[0]!.defaultUrl;
  void chrome.tabs.create({ url: targetUrl });
});

openOptionsBtn.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.signalRecordings && "newValue" in changes.signalRecordings) {
    currentRecordings = Array.isArray(changes.signalRecordings.newValue)
      ? (changes.signalRecordings.newValue as RecordedReading[])
      : [];
    renderHistoryBox(currentForecast);
  }
  if (area === "local" && changes.settings?.newValue) {
    currentSettings = { ...DEFAULT_SETTINGS, ...changes.settings.newValue };
    updateProfilePill();
    renderPopupSetup();
  }
});

void init();
