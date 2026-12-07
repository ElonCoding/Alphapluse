import { buildIndicatorToggleList } from "../engine/consensus.ts";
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
  type ChartContext,
  type CustomIndicatorConfig,
  type DirectionSignal,
  type ForecastResult,
  type RecordedReading,
  type TimeframeMode,
  type TradingStyle
} from "../types/market.ts";

export interface TradingProfileState {
  tradingStyle: TradingStyle;
  preferredTimeframe: string;
  timeframeMode: TimeframeMode;
  tradingProfileConfirmed: boolean;
}

export interface OverlayController {
  render(
    context: ChartContext | null,
    forecast: ForecastResult | null,
    loading?: boolean,
    errorMsg?: string | null
  ): void;
  setVisible(visible: boolean): void;
  setPosition(pos: { x: number; y: number } | null): void;
  setTechMode(enabled: boolean): void;
  setTradingProfile(profile: TradingProfileState): void;
  setRecordings(recordings: readonly RecordedReading[]): void;
  setIndicatorConfig(
    enabledIndicators: readonly string[],
    customIndicators: readonly CustomIndicatorConfig[]
  ): void;
  destroy(): void;
}

type HudTab = "pulse" | "history" | "indicators";

interface SignalHistoryEntry {
  signal: DirectionSignal;
  confidence: number;
  abstained: boolean;
  generatedAt: number;
}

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
  const geom = computeSparklineGeometry(closes, 128, 28, 2, 3);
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
  svg.setAttribute("class", "ap-sparkline-svg");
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

export function createOverlay(options: {
  onRefresh: () => void;
  onPositionSave?: (pos: { x: number; y: number }) => void;
  onToggleTech?: (showTech: boolean) => void;
  onToggleIndicator?: (id: string, enabled: boolean, isCustom: boolean) => void;
  onRemoveCustomIndicator?: (id: string) => void;
  onOpenOptions?: () => void;
  onSaveTradingProfile?: (profile: TradingProfileState) => void;
  onRecordNow?: () => void;
  onClearRecordings?: () => void;
  onManualSymbol?: (symbol: string) => void;
  onClearManualSymbol?: () => void;
}): OverlayController {
  const existing = document.getElementById("alphapulse-hud");
  if (existing) existing.remove();

  let techMode = false;
  let activeTab: HudTab = "pulse";
  let setupOpen = false;
  let manualPickerOpen = false;
  let profileState: TradingProfileState = {
    tradingStyle: "intraday",
    preferredTimeframe: "15m",
    timeframeMode: "chart_sync",
    tradingProfileConfirmed: false
  };
  let draftStyle: TradingStyle = profileState.tradingStyle;
  let draftTf: string = profileState.preferredTimeframe;
  let draftTfMode: TimeframeMode = profileState.timeframeMode;
  let recordings: RecordedReading[] = [];

  let enabledIndicators: string[] = [...DEFAULT_ENABLED_INDICATORS];
  let customIndicators: CustomIndicatorConfig[] = [];
  let lastContext: ChartContext | null = null;
  let lastForecast: ForecastResult | null = null;
  let lastLoading = false;
  let lastError: string | null = null;
  let historyKey = "";
  let signalHistory: SignalHistoryEntry[] = [];

  const root = el("div");
  root.id = "alphapulse-hud";

  const header = el("div", "ap-header");
  const brand = el("div", "ap-brand");
  const dot = el("span", "ap-dot ap-dot-idle");
  const title = el("span", undefined, "AlphaPulse");
  const profileBtn = el("button", "ap-profile-pill", "SETUP");
  profileBtn.type = "button";
  profileBtn.title = "Configure trading style & timeframe";
  profileBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    draftStyle = profileState.tradingStyle;
    draftTf = profileState.preferredTimeframe;
    draftTfMode = profileState.timeframeMode;
    setupOpen = !setupOpen;
    render(lastContext, lastForecast, lastLoading, lastError);
  });
  brand.append(dot, title, profileBtn);

  const actions = el("div", "ap-header-actions");

  const techBtn = el("button", "ap-tech-btn", "Tech");
  techBtn.title = "Toggle technical indicators & model breakdown";
  techBtn.type = "button";
  techBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    techMode = !techMode;
    if (techMode) activeTab = "indicators";
    else if (activeTab === "indicators") activeTab = "pulse";
    techBtn.classList.toggle("ap-tech-active", techMode);
    options.onToggleTech?.(techMode);
    render(lastContext, lastForecast, lastLoading, lastError);
  });

  const refreshBtn = el("button", "ap-icon-btn", "↻");
  refreshBtn.title = "Refresh forecast";
  refreshBtn.type = "button";
  refreshBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    options.onRefresh();
  });

  const settingsBtn = el("button", "ap-icon-btn", "⚙");
  settingsBtn.title = "Open settings";
  settingsBtn.type = "button";
  settingsBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    options.onOpenOptions?.();
  });

  const collapseBtn = el("button", "ap-icon-btn", "−");
  collapseBtn.title = "Collapse/Expand";
  collapseBtn.type = "button";
  collapseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const collapsed = root.classList.toggle("ap-collapsed");
    collapseBtn.textContent = collapsed ? "+" : "−";
  });

  actions.append(techBtn, refreshBtn, settingsBtn, collapseBtn);
  header.append(brand, actions);

  const body = el("div", "ap-body");
  root.append(header, body);
  document.body.appendChild(root);

  // Dragging support
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  header.addEventListener("mousedown", (e) => {
    if ((e.target as HTMLElement)?.closest("button")) return;
    dragging = true;
    const rect = root.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
  });

  const onMouseMove = (e: MouseEvent) => {
    if (!dragging) return;
    const x = Math.max(8, Math.min(window.innerWidth - root.offsetWidth - 8, e.clientX - offsetX));
    const y = Math.max(8, Math.min(window.innerHeight - root.offsetHeight - 8, e.clientY - offsetY));
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
    root.style.right = "auto";
  };

  const onMouseUp = () => {
    if (!dragging) return;
    dragging = false;
    if (options.onPositionSave) {
      const rect = root.getBoundingClientRect();
      options.onPositionSave({ x: rect.left, y: rect.top });
    }
  };

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);

  function updateStatusDot(forecast: ForecastResult | null, loading: boolean, errorMsg: string | null): void {
    dot.className = "ap-dot";
    if (loading) {
      dot.classList.add("ap-dot-warn");
      return;
    }
    if (errorMsg || !forecast) {
      dot.classList.add("ap-dot-idle");
      return;
    }
    if (forecast.dataQuality === "healthy") {
      dot.classList.add("ap-dot-good");
    } else if (forecast.dataQuality === "stale") {
      dot.classList.add("ap-dot-bad");
    } else {
      dot.classList.add("ap-dot-warn");
    }
  }

  function recordHistory(forecast: ForecastResult): void {
    const key = `${forecast.exchange}:${forecast.symbol}:${forecast.interval}`;
    if (key !== historyKey) {
      historyKey = key;
      signalHistory = [];
    }
    const prev = signalHistory[signalHistory.length - 1];
    if (!prev || prev.generatedAt !== forecast.generatedAt) {
      signalHistory.push({
        signal: forecast.signal,
        confidence: forecast.confidence,
        abstained: forecast.abstained,
        generatedAt: forecast.generatedAt
      });
      if (signalHistory.length > 8) {
        signalHistory = signalHistory.slice(-8);
      }
    }
  }

  function updateProfilePill(): void {
    if (!profileState.tradingProfileConfirmed) {
      profileBtn.textContent = "SETUP ▾";
      profileBtn.classList.add("ap-profile-unconfirmed");
      return;
    }
    profileBtn.classList.remove("ap-profile-unconfirmed");
    const preset = getTradingProfile(profileState.tradingStyle);
    const tfLabel =
      profileState.timeframeMode === "locked"
        ? profileState.preferredTimeframe
        : "SYNC";
    profileBtn.textContent = `${preset.shortTag} · ${tfLabel} ▾`;
  }

  function renderSetupGate(): void {
    const wrap = el("div", "ap-setup-card");
    wrap.append(
      el("div", "ap-setup-title", "Configure Your Trading Pulse"),
      el(
        "div",
        "ap-setup-sub",
        "Select your trading type & timeframe so readings, recordings, and historical data match your strategy."
      )
    );

    const styleLbl = el("div", "ap-setup-lbl", "1. Trading Type");
    const styleGrid = el("div", "ap-style-grid");
    for (const styleKey of TRADING_STYLE_ORDER) {
      const preset = TRADING_PROFILES[styleKey];
      const btn = el(
        "button",
        draftStyle === styleKey ? "ap-style-btn ap-style-active" : "ap-style-btn"
      );
      btn.type = "button";
      btn.append(
        el("span", "ap-style-name", preset.label),
        el("span", "ap-style-range", preset.recommendedTimeframes.slice(0, 3).join(" / "))
      );
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        draftStyle = styleKey;
        if (!preset.recommendedTimeframes.includes(draftTf)) {
          draftTf = preset.defaultTimeframe;
        }
        render(lastContext, lastForecast, lastLoading, lastError);
      });
      styleGrid.appendChild(btn);
    }

    const activePreset = TRADING_PROFILES[draftStyle];
    const tfLbl = el("div", "ap-setup-lbl", "2. Timeframe");
    const tfGrid = el("div", "ap-tf-grid");

    const syncBtn = el(
      "button",
      draftTfMode === "chart_sync" ? "ap-tf-btn ap-tf-active" : "ap-tf-btn",
      "Sync Chart"
    );
    syncBtn.type = "button";
    syncBtn.title = "Automatically follow your active chart timeframe";
    syncBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      draftTfMode = "chart_sync";
      render(lastContext, lastForecast, lastLoading, lastError);
    });
    tfGrid.appendChild(syncBtn);

    for (const tf of SUPPORTED_TIMEFRAMES) {
      const isRec = activePreset.recommendedTimeframes.includes(tf);
      const isSelected = draftTfMode === "locked" && draftTf === tf;
      const cls = isSelected
        ? "ap-tf-btn ap-tf-active"
        : isRec
        ? "ap-tf-btn ap-tf-rec"
        : "ap-tf-btn";
      const btn = el("button", cls, tf);
      btn.type = "button";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        draftTfMode = "locked";
        draftTf = tf;
        render(lastContext, lastForecast, lastLoading, lastError);
      });
      tfGrid.appendChild(btn);
    }

    const hint = el(
      "div",
      "ap-setup-hint",
      `${activePreset.label}: ${activePreset.description} (${activePreset.riskNote}).`
    );

    const actionsRow = el("div", "ap-setup-actions");
    const saveBtn = el("button", "ap-setup-cta", "Activate AlphaPulse →");
    saveBtn.type = "button";
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setupOpen = false;
      profileState = {
        tradingStyle: draftStyle,
        preferredTimeframe: draftTf,
        timeframeMode: draftTfMode,
        tradingProfileConfirmed: true
      };
      updateProfilePill();
      options.onSaveTradingProfile?.(profileState);
      render(lastContext, lastForecast, lastLoading, lastError);
    });
    actionsRow.appendChild(saveBtn);

    if (profileState.tradingProfileConfirmed) {
      const cancelBtn = el("button", "ap-setup-cancel", "Cancel");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setupOpen = false;
        render(lastContext, lastForecast, lastLoading, lastError);
      });
      actionsRow.appendChild(cancelBtn);
    }

    wrap.append(styleLbl, styleGrid, tfLbl, tfGrid, hint, actionsRow);
    body.appendChild(wrap);
  }

  function renderHistoryTab(forecast: ForecastResult): void {
    const histBox = el("div", "ap-hist-tab");

    // 1. Pulse Historical Data Summary
    const hs = forecast.historicalSummary;
    const dataCard = el("div", "ap-tech-card");
    const dataHdr = el("div", "ap-hist-hdr");
    dataHdr.append(
      el("span", "ap-section-title", `Pulse Historical Data (${forecast.interval})`),
      el("span", "ap-tech-v", `${forecast.candleCount} bars`)
    );
    dataCard.appendChild(dataHdr);

    if (hs) {
      const statsGrid = el("div", "ap-ind-grid");
      const chgCls = hs.periodChangePct >= 0 ? "ap-ind-v ap-lbl-up" : "ap-ind-v ap-lbl-down";
      const stats: Array<[string, string, string]> = [
        ["Period High", formatPrice(hs.periodHigh), "ap-ind-v"],
        ["Period Low", formatPrice(hs.periodLow), "ap-ind-v"],
        ["Period Return", formatPercent(hs.periodChangePct, true, 2), chgCls],
        ["Feed Source", formatDataSourceLabel(forecast.dataSource), "ap-ind-v"]
      ];
      for (const [k, v, cls] of stats) {
        const cell = el("div", "ap-ind-cell");
        cell.append(el("span", "ap-ind-k", k), el("span", cls, v));
        statsGrid.appendChild(cell);
      }
      dataCard.appendChild(statsGrid);

      if (hs.recentBars.length > 0) {
        const barList = el("div", "ap-bar-list");
        for (const b of hs.recentBars.slice(0, 6)) {
          const row = el("div", "ap-bar-row");
          const t = new Date(b.closeTime).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
          });
          const barChg = b.open > 0 ? (b.close - b.open) / b.open : 0;
          const chgEl = el(
            "span",
            barChg >= 0 ? "ap-bar-chg ap-lbl-up" : "ap-bar-chg ap-lbl-down",
            formatPercent(barChg, true, 2)
          );
          row.append(
            el("span", "ap-bar-time", t),
            el("span", "ap-bar-close", formatPrice(b.close)),
            chgEl
          );
          barList.appendChild(row);
        }
        dataCard.appendChild(barList);
      }
    } else {
      dataCard.appendChild(el("div", "ap-muted-xs", "Waiting for historical bars..."));
    }
    histBox.appendChild(dataCard);

    // 2. Recorded Readings Log
    const recCard = el("div", "ap-tech-card");
    const recHdr = el("div", "ap-hist-hdr");
    recHdr.append(el("span", "ap-section-title", `Recorded Signals (${recordings.length})`));
    const recBtns = el("div", "ap-rec-btns");
    const recNowBtn = el("button", "ap-mini-btn", "+ Record");
    recNowBtn.type = "button";
    recNowBtn.title = "Record current reading now";
    recNowBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      options.onRecordNow?.();
    });
    const clearBtn = el("button", "ap-mini-btn ap-mini-danger", "Clear");
    clearBtn.type = "button";
    clearBtn.title = "Clear recorded readings";
    clearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      options.onClearRecordings?.();
    });
    recBtns.append(recNowBtn, clearBtn);
    recHdr.appendChild(recBtns);
    recCard.appendChild(recHdr);

    if (recordings.length === 0) {
      recCard.appendChild(
        el("div", "ap-muted-xs", "No readings recorded yet. Signals auto-record as you trade.")
      );
    } else {
      const recList = el("div", "ap-rec-list");
      for (const r of recordings.slice(0, 12)) {
        const row = el("div", "ap-rec-row");
        const timeStr = new Date(r.recordedAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit"
        });
        const badgeCls =
          r.abstained || r.signal === "NEUTRAL"
            ? "ap-driver-pill ap-pill-neut"
            : r.signal === "UP"
            ? "ap-driver-pill ap-pill-bull"
            : "ap-driver-pill ap-pill-bear";
        const badgeTxt =
          r.abstained || r.signal === "NEUTRAL"
            ? "WAIT"
            : r.signal === "UP"
            ? "BUY"
            : "SELL";
        const preset = getTradingProfile(r.tradingStyle);
        row.append(
          el("span", "ap-rec-meta", `${timeStr} · ${r.symbol} ${r.interval} (${preset.shortTag})`),
          el("span", "ap-rec-price", formatPrice(r.price)),
          el("span", badgeCls, badgeTxt)
        );
        recList.appendChild(row);
      }
      recCard.appendChild(recList);
    }
    histBox.appendChild(recCard);

    body.appendChild(histBox);
  }

  function render(
    context: ChartContext | null,
    forecast: ForecastResult | null,
    loading = false,
    errorMsg: string | null = null
  ): void {
    lastContext = context;
    lastForecast = forecast;
    lastLoading = loading;
    lastError = errorMsg;

    updateProfilePill();
    updateStatusDot(forecast, loading, errorMsg);
    refreshBtn.classList.toggle("ap-spinning", loading);
    body.replaceChildren();

    if (!profileState.tradingProfileConfirmed || setupOpen) {
      renderSetupGate();
      return;
    }

    if (!context || manualPickerOpen) {
      const manualBox = el("div", "ap-manual-box");
      manualBox.appendChild(
        el(
          "div",
          "ap-empty-state",
          context
            ? `Current asset: ${context.symbol}. Enter a symbol or pick one below to switch:`
            : "Auto-detecting chart on this platform. If your broker hides the symbol in canvas, enter or pick an asset below:"
        )
      );
      const row = el("div", "ap-manual-row");
      const input = el("input", "ap-manual-input") as HTMLInputElement;
      input.type = "text";
      input.placeholder = "e.g. EUR/USD, BTCUSDT, GOLD";
      const submit = () => {
        const val = input.value.trim().toUpperCase();
        if (val) {
          manualPickerOpen = false;
          options.onManualSymbol?.(val);
        }
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") submit();
      });
      const goBtn = el("button", "ap-manual-btn", "Analyze");
      goBtn.type = "button";
      goBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        submit();
      });
      row.append(input, goBtn);
      manualBox.appendChild(row);

      const chips = el("div", "ap-manual-chips");
      for (const sym of ["EUR/USD", "GBP/USD", "BTC/USD", "GOLD"]) {
        const chip = el("button", "ap-chip-btn", sym);
        chip.type = "button";
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          manualPickerOpen = false;
          options.onManualSymbol?.(sym);
        });
        chips.appendChild(chip);
      }
      if (context) {
        const autoBtn = el("button", "ap-chip-btn", "Auto-detect");
        autoBtn.type = "button";
        autoBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          manualPickerOpen = false;
          options.onClearManualSymbol?.();
        });
        const cancelBtn = el("button", "ap-chip-btn", "Cancel");
        cancelBtn.type = "button";
        cancelBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          manualPickerOpen = false;
          render(lastContext, lastForecast, lastLoading, lastError);
        });
        chips.append(autoBtn, cancelBtn);
      }
      manualBox.appendChild(chips);
      body.appendChild(manualBox);
      return;
    }

    // Symbol & live price header row
    const meta = el("div", "ap-chart-meta");
    const metaLeft = el("div", "ap-meta-left");
    const activeInterval = forecast?.interval ?? (profileState.timeframeMode === "locked" ? profileState.preferredTimeframe : context.interval);
    const editSymBtn = el("button", "ap-edit-sym-btn", "✎");
    editSymBtn.type = "button";
    editSymBtn.title = "Switch or manually enter asset symbol";
    editSymBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      manualPickerOpen = true;
      render(lastContext, lastForecast, lastLoading, lastError);
    });
    metaLeft.append(
      el("span", "ap-symbol-tag", context.symbol),
      editSymBtn,
      el("span", "ap-interval-pill", activeInterval),
      el(
        "span",
        "ap-exchange-tag",
        context.platformName && context.platformName !== "Chart"
          ? `${context.exchange} · ${context.platformName}`
          : context.exchange
      )
    );
    const livePrice = context.lastPrice ?? forecast?.liveChartPrice ?? forecast?.priceContext?.currentClose ?? null;
    const priceTag = el("span", "ap-price-tag", formatPrice(livePrice));
    meta.append(metaLeft, priceTag);
    body.appendChild(meta);

    if (loading && !forecast) {
      body.appendChild(el("div", "ap-empty-state", `Analyzing ${activeInterval} historical & chart data...`));
      return;
    }

    if (!forecast) {
      body.appendChild(
        el("div", "ap-note", errorMsg || "Forecast unavailable. Click ↻ to retry.")
      );
      return;
    }

    recordHistory(forecast);

    // 3-Tab Switcher (Pulse | History | Indicators)
    const tabBar = el("div", "ap-tab-bar");
    const tabs: Array<{ id: HudTab; label: string }> = [
      { id: "pulse", label: "Pulse" },
      { id: "history", label: `History (${recordings.length})` },
      { id: "indicators", label: "Indicators" }
    ];
    for (const t of tabs) {
      const btn = el(
        "button",
        activeTab === t.id ? "ap-tab-btn ap-tab-active" : "ap-tab-btn",
        t.label
      );
      btn.type = "button";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        activeTab = t.id;
        techMode = t.id === "indicators";
        techBtn.classList.toggle("ap-tech-active", techMode);
        render(lastContext, lastForecast, lastLoading, lastError);
      });
      tabBar.appendChild(btn);
    }
    body.appendChild(tabBar);

    if (activeTab === "history") {
      renderHistoryTab(forecast);
      const qInfo = formatQualityLabel(forecast.dataQuality);
      const footer = el("div", "ap-footer");
      footer.append(
        el(
          "span",
          undefined,
          `${formatDataSourceLabel(forecast.dataSource)} · ${qInfo.label} · ${forecast.candleCount} bars (${formatFreshness(forecast.freshnessMs)})`
        ),
        el("span", undefined, `v${forecast.modelVersion}`)
      );
      body.appendChild(footer);
      return;
    }

    if (activeTab === "pulse") {

    // Hero Signal Card
    const cardTone =
      forecast.abstained || forecast.signal === "NEUTRAL"
        ? "ap-card-neutral"
        : forecast.signal === "UP"
        ? "ap-card-up"
        : "ap-card-down";
    const card = el("div", `ap-signal-card ${cardTone}`);

    const cardTop = el("div", "ap-signal-top");
    const sigClass =
      forecast.abstained || forecast.signal === "NEUTRAL"
        ? "ap-signal-badge ap-signal-neutral"
        : forecast.signal === "UP"
        ? "ap-signal-badge ap-signal-up"
        : "ap-signal-badge ap-signal-down";
    const sigText = formatSignalTitle(forecast.signal, forecast.abstained);

    const confWrap = el("div", "ap-conf-wrap");
    const convictionText = formatConvictionLabel(forecast.confidence, forecast.abstained);
    const confVal = forecast.abstained
      ? convictionText
      : `${(forecast.confidence * 100).toFixed(0)}% conf · ${convictionText}`;
    const regimeInfo = formatRegimeLabel(forecast.regime);
    const regimePill = el("div", `ap-regime-pill ap-mood-${regimeInfo.mood}`, regimeInfo.title);
    regimePill.title = `${regimeInfo.hint} · ${convictionText}`;
    confWrap.append(
      el("div", "ap-conf-val", confVal),
      regimePill
    );

    cardTop.append(el("div", sigClass, sigText), confWrap);

    const horizonPrefix = forecast.horizonLabel ? `[${forecast.horizonLabel}] ` : "";
    const summary = el("div", "ap-summary-text", `${horizonPrefix}${buildPlainSummary(forecast)}`);
    card.append(cardTop, summary);
    body.appendChild(card);

    // Probability distribution bar
    const probSection = el("div", "ap-prob-section");
    const bar = el("div", "ap-prob-bar");
    const pUp = el("div", "ap-prob-up");
    pUp.style.width = `${(forecast.probabilities.up * 100).toFixed(1)}%`;
    const pFlat = el("div", "ap-prob-flat");
    pFlat.style.width = `${(forecast.probabilities.flat * 100).toFixed(1)}%`;
    const pDown = el("div", "ap-prob-down");
    pDown.style.width = `${(forecast.probabilities.down * 100).toFixed(1)}%`;
    bar.append(pUp, pFlat, pDown);

    const labels = el("div", "ap-prob-labels");
    const upLbl = el("span", "ap-lbl-up", `↑ Up ${(forecast.probabilities.up * 100).toFixed(0)}%`);
    const flatLbl = el("span", "ap-lbl-flat", `→ Flat ${(forecast.probabilities.flat * 100).toFixed(0)}%`);
    const downLbl = el("span", "ap-lbl-down", `↓ Down ${(forecast.probabilities.down * 100).toFixed(0)}%`);
    labels.append(upLbl, flatLbl, downLbl);
    probSection.append(bar, labels);
    body.appendChild(probSection);

    // Indicator Consensus & Silver Correlation Strip
    if (forecast.indicatorConsensus) {
      const ic = forecast.indicatorConsensus;
      const consBox = el("div", "ap-consensus-box");
      const consRow = el("div", "ap-consensus-row ap-consensus-clickable");
      consRow.title = "Click to toggle individual indicators";
      consRow.addEventListener("click", () => {
        techMode = !techMode;
        activeTab = techMode ? "indicators" : "pulse";
        techBtn.classList.toggle("ap-tech-active", techMode);
        options.onToggleTech?.(techMode);
        render(lastContext, lastForecast, lastLoading, lastError);
      });
      consRow.append(
        el("span", "ap-consensus-title", `Indicators (${ic.totalCount})`),
        el("span", "ap-consensus-counts", `${ic.buyCount} BUY · ${ic.sellCount} SELL`)
      );
      consBox.appendChild(consRow);

      const silverText = formatSilverBadge(ic);
      if (silverText) {
        const sc = ic.silverCorrelation!;
        const silverCls =
          sc.vote === "BUY" ? "ap-silver-pill ap-pill-bull" : sc.vote === "SELL" ? "ap-silver-pill ap-pill-bear" : "ap-silver-pill ap-pill-neut";
        const silverRow = el("div", silverCls, silverText);
        silverRow.title = "Cross-asset Silver (SI=F) correlation & directional alignment";
        consBox.appendChild(silverRow);
      }
      body.appendChild(consBox);
    }

    // Sparkline + Expected Move / Volatility Strip
    if (forecast.priceContext?.recentCloses.length || forecast.volatilityEstimate > 0) {
      const pulseStrip = el("div", "ap-pulse-strip");
      const sparkWrap = el("div", "ap-spark-wrap");
      sparkWrap.title = "Recent price trend (last 24 finalized candles)";
      const svg = forecast.priceContext?.recentCloses
        ? buildSparklineSvg(forecast.priceContext.recentCloses, forecast.signal, forecast.abstained)
        : null;
      if (svg) {
        sparkWrap.appendChild(svg);
      } else {
        sparkWrap.appendChild(el("span", "ap-muted-xs", "No chart history"));
      }

      const metricsWrap = el("div", "ap-quick-metrics");
      const moveRow = el("div", "ap-qm-row");
      const moveCls =
        forecast.expectedReturn > 0.00005
          ? "ap-qm-val ap-lbl-up"
          : forecast.expectedReturn < -0.00005
          ? "ap-qm-val ap-lbl-down"
          : "ap-qm-val";
      moveRow.append(
        el("span", "ap-qm-lbl", "Est. Move"),
        el("span", moveCls, formatPercent(forecast.expectedReturn, true, 2))
      );
      const volRow = el("div", "ap-qm-row");
      volRow.append(
        el("span", "ap-qm-lbl", "Volatility"),
        el("span", "ap-qm-val", formatPercent(forecast.volatilityEstimate, false, 2))
      );
      metricsWrap.append(moveRow, volRow);
      pulseStrip.append(sparkWrap, metricsWrap);
      body.appendChild(pulseStrip);
    }

    // Key Drivers ("Why this signal")
    if (forecast.contributions.length > 0) {
      const drivers = el("div", "ap-drivers");
      drivers.appendChild(el("div", "ap-section-title", "Why this signal"));
      for (const c of forecast.contributions) {
        const d = formatDriverDisplay(c);
        const row = el("div", "ap-driver-row");
        row.title = getIndicatorTooltip(c.feature);
        const right = el("div", "ap-driver-right");
        const impactCls =
          d.impact === "bullish"
            ? "ap-pill-bull"
            : d.impact === "bearish"
            ? "ap-pill-bear"
            : "ap-pill-neut";
        right.append(
          el("span", "ap-driver-val", d.valueText),
          el("span", `ap-driver-pill ${impactCls}`, d.impactLabel)
        );
        row.append(el("span", "ap-driver-name", d.label), right);
        drivers.appendChild(row);
      }
      body.appendChild(drivers);
    }

    // Recent Signal History Strip
    if (signalHistory.length > 1) {
      const histRow = el("div", "ap-history-row");
      histRow.appendChild(el("span", "ap-history-lbl", "Recent"));
      const dotsWrap = el("div", "ap-history-dots");
      for (const entry of signalHistory) {
        const cls =
          entry.abstained || entry.signal === "NEUTRAL"
            ? "ap-hist-chip ap-hist-neut"
            : entry.signal === "UP"
            ? "ap-hist-chip ap-hist-up"
            : "ap-hist-chip ap-hist-down";
        const sym = entry.abstained || entry.signal === "NEUTRAL" ? "◆" : entry.signal === "UP" ? "▲" : "▼";
        const chip = el("span", cls, sym);
        const timeStr = new Date(entry.generatedAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit"
        });
        const histLabel =
          entry.abstained || entry.signal === "NEUTRAL"
            ? "STAY NEUTRAL"
            : entry.signal === "UP"
            ? "BUY"
            : "SELL";
        chip.title = entry.abstained
          ? `${timeStr} · ${histLabel}`
          : `${timeStr} · ${histLabel} ${(entry.confidence * 100).toFixed(0)}%`;
        dotsWrap.appendChild(chip);
      }
      histRow.appendChild(dotsWrap);
      body.appendChild(histRow);
    }
    } // end pulse tab

    // Expandable Technical Details Drawer
    if (activeTab === "indicators" || techMode) {
      const techBox = el("div", "ap-tech-box");
      techBox.appendChild(el("div", "ap-section-title", "Technical Breakdown"));

      // Model Ensemble Breakdown
      if (forecast.modelBreakdown) {
        const mb = forecast.modelBreakdown;
        const ensCard = el("div", "ap-tech-card");
        const linRow = el("div", "ap-tech-line");
        linRow.append(
          el("span", "ap-tech-k", "Linear Softmax"),
          el(
            "span",
            "ap-tech-v",
            `↑${(mb.linear.up * 100).toFixed(0)}% · →${(mb.linear.flat * 100).toFixed(0)}% · ↓${(mb.linear.down * 100).toFixed(0)}%`
          )
        );
        ensCard.appendChild(linRow);

        if (mb.knn) {
          const knnRow = el("div", "ap-tech-line");
          knnRow.append(
            el("span", "ap-tech-k", `kNN (k=${mb.knn.neighborCount}, d=${mb.knn.meanDistance.toFixed(2)})`),
            el(
              "span",
              "ap-tech-v",
              `↑${(mb.knn.up * 100).toFixed(0)}% · →${(mb.knn.flat * 100).toFixed(0)}% · ↓${(mb.knn.down * 100).toFixed(0)}%`
            )
          );
          ensCard.appendChild(knnRow);
        }
        techBox.appendChild(ensCard);
      }

      // 20-Bar Price Range (Support / Resistance)
      if (forecast.priceContext) {
        const pc = forecast.priceContext;
        const rangeBox = el("div", "ap-tech-card");
        const rangeHdr = el("div", "ap-tech-line");
        rangeHdr.append(
          el("span", "ap-tech-k", "20-Bar Range"),
          el("span", "ap-tech-v", `${Math.round(pc.rangePosition * 100)}% pos`)
        );
        const rangeTrack = el("div", "ap-range-track");
        const rangeFill = el("div", "ap-range-fill");
        rangeFill.style.width = `${(pc.rangePosition * 100).toFixed(1)}%`;
        const rangeThumb = el("div", "ap-range-thumb");
        rangeThumb.style.left = `${(pc.rangePosition * 100).toFixed(1)}%`;
        rangeTrack.append(rangeFill, rangeThumb);

        const rangeBounds = el("div", "ap-range-bounds");
        rangeBounds.append(
          el("span", undefined, `L: ${formatPrice(pc.low20)}`),
          el("span", undefined, `H: ${formatPrice(pc.high20)}`)
        );
        rangeBox.append(rangeHdr, rangeTrack, rangeBounds);
        techBox.appendChild(rangeBox);
      }

      // Full Indicators Grid
      if (forecast.features) {
        const f = forecast.features;
        const grid = el("div", "ap-ind-grid");
        const items: Array<[string, string, string]> = [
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
        for (const [k, v, key] of items) {
          const cell = el("div", "ap-ind-cell");
          cell.title = getIndicatorTooltip(key);
          cell.append(el("span", "ap-ind-k", k), el("span", "ap-ind-v", v));
          grid.appendChild(cell);
        }
        techBox.appendChild(grid);
      }

      // All Indicator Votes (15+ Toggleable Consensus Breakdown)
      const ic = forecast.indicatorConsensus ?? null;
      const toggleRows = buildIndicatorToggleList({
        enabledIndicators,
        customIndicators,
        consensus: ic
      });
      if (toggleRows.length > 0) {
        const hdrText = ic ? `Indicator Votes (${formatConsensusSummary(ic)})` : "Indicators";
        const votesHdr = el("div", "ap-section-title", hdrText);
        techBox.appendChild(votesHdr);
        const votesList = el("div", "ap-votes-list");
        for (const ind of toggleRows) {
          const row = el(
            "div",
            ind.enabled
              ? "ap-driver-row ap-ind-toggle-row"
              : "ap-driver-row ap-ind-toggle-row ap-ind-disabled"
          );
          row.title = ind.reason ? `${ind.category}: ${ind.reason}` : ind.description;

          const left = el("label", "ap-ind-toggle-label");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "ap-ind-checkbox";
          cb.checked = ind.enabled;
          cb.addEventListener("change", (e) => {
            e.stopPropagation();
            options.onToggleIndicator?.(ind.id, cb.checked, ind.isCustom);
          });
          left.append(cb, el("span", "ap-driver-name", ind.name));

          const right = el("div", "ap-driver-right");
          if (!ind.enabled) {
            right.append(el("span", "ap-driver-val", "OFF"));
          } else {
            if (ind.valueText) {
              right.append(el("span", "ap-driver-val", ind.valueText));
            }
            if (ind.vote === "BUY") {
              right.append(el("span", "ap-driver-pill ap-pill-bull", "BUY"));
            } else if (ind.vote === "SELL") {
              right.append(el("span", "ap-driver-pill ap-pill-bear", "SELL"));
            }
          }

          if (ind.isCustom && options.onRemoveCustomIndicator) {
            const rmBtn = el("button", "ap-ind-remove-btn", "×");
            rmBtn.type = "button";
            rmBtn.title = "Remove custom indicator";
            rmBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              options.onRemoveCustomIndicator?.(ind.id);
            });
            right.appendChild(rmBtn);
          }

          row.append(left, right);
          votesList.appendChild(row);
        }
        techBox.appendChild(votesList);
      }

      body.appendChild(techBox);
    }

    // Footer
    const qInfo = formatQualityLabel(forecast.dataQuality);
    const footer = el("div", "ap-footer");
    footer.append(
      el(
        "span",
        undefined,
        `${formatDataSourceLabel(forecast.dataSource)} · ${qInfo.label} · ${forecast.candleCount} bars (${formatFreshness(forecast.freshnessMs)})`
      ),
      el("span", undefined, `v${forecast.modelVersion}`)
    );
    body.appendChild(footer);
  }

  function setVisible(visible: boolean): void {
    root.classList.toggle("ap-hidden", !visible);
  }

  function setPosition(pos: { x: number; y: number } | null): void {
    if (!pos) {
      root.style.left = "";
      root.style.top = "";
      root.style.right = "";
      return;
    }
    const maxW = Math.max(8, (window.innerWidth || 1200) - (root.offsetWidth || 304) - 8);
    const maxH = Math.max(8, (window.innerHeight || 800) - (root.offsetHeight || 200) - 8);
    const x = Math.max(8, Math.min(maxW, pos.x));
    const y = Math.max(8, Math.min(maxH, pos.y));
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
    root.style.right = "auto";
  }

  function setTechMode(enabled: boolean): void {
    techMode = enabled;
    if (enabled && activeTab === "pulse") {
      activeTab = "indicators";
    } else if (!enabled && activeTab === "indicators") {
      activeTab = "pulse";
    }
    techBtn.classList.toggle("ap-tech-active", techMode);
    if (lastContext || lastForecast) {
      render(lastContext, lastForecast, lastLoading, lastError);
    }
  }

  function setTradingProfile(profile: TradingProfileState): void {
    profileState = { ...profile };
    draftStyle = profile.tradingStyle;
    draftTf = profile.preferredTimeframe;
    draftTfMode = profile.timeframeMode;
    updateProfilePill();
    if (lastContext || lastForecast || !profile.tradingProfileConfirmed) {
      render(lastContext, lastForecast, lastLoading, lastError);
    }
  }

  function setRecordings(nextRecordings: readonly RecordedReading[]): void {
    recordings = [...nextRecordings];
    if (lastContext || lastForecast) {
      render(lastContext, lastForecast, lastLoading, lastError);
    }
  }

  function setIndicatorConfig(
    nextEnabled: readonly string[],
    nextCustom: readonly CustomIndicatorConfig[]
  ): void {
    enabledIndicators = [...nextEnabled];
    customIndicators = nextCustom.map((c) => ({ ...c }));
    if (lastContext || lastForecast) {
      render(lastContext, lastForecast, lastLoading, lastError);
    }
  }

  function destroy(): void {
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    root.remove();
  }

  return {
    render,
    setVisible,
    setPosition,
    setTechMode,
    setTradingProfile,
    setRecordings,
    setIndicatorConfig,
    destroy
  };
}
