import { DEFAULT_SETTINGS, type ChartContext, type ExtensionSettings, type ForecastResult } from "../types/market.ts";
import { detectChartFromDocument } from "./detector.ts";
import { createOverlay } from "./overlay.ts";

let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let lastContextKey = "";
let currentContext: ChartContext | null = null;
let currentForecast: ForecastResult | null = null;
let refreshTimer: number | null = null;
let debounceTimer: number | null = null;

const overlay = createOverlay({
  onRefresh: () => {
    void evaluateCurrentChart(true);
  }
});

async function loadSettings(): Promise<void> {
  try {
    const res = await chrome.storage.local.get(["settings"]);
    if (res.settings) {
      settings = { ...DEFAULT_SETTINGS, ...res.settings };
    }
    overlay.setVisible(settings.overlayEnabled);
  } catch {
    // Ignore storage errors outside extension context
  }
}

async function evaluateCurrentChart(force = false): Promise<void> {
  const ctx = detectChartFromDocument(document);
  currentContext = ctx;

  if (!ctx) {
    overlay.render(null, null, false);
    return;
  }

  const key = `${ctx.exchange}:${ctx.symbol}:${ctx.interval}`;
  if (force || key !== lastContextKey || !currentForecast) {
    lastContextKey = key;
    overlay.render(ctx, currentForecast, true);
  }

  try {
    const response = (await chrome.runtime.sendMessage({
      type: "ANALYZE_CHART",
      payload: ctx
    })) as { forecast?: ForecastResult } | undefined;

    if (response?.forecast) {
      currentForecast = response.forecast;
      overlay.render(ctx, currentForecast, false);
    }
  } catch {
    overlay.render(ctx, currentForecast, false);
  }
}

function scheduleRefreshLoop(): void {
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer);
  }
  const ms = Math.max(10, settings.refreshIntervalSec) * 1000;
  refreshTimer = window.setInterval(() => {
    void evaluateCurrentChart(false);
  }, ms);
}

// Observe TradingView SPA title/DOM mutations for symbol/timeframe switches
const observer = new MutationObserver(() => {
  if (debounceTimer !== null) window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    const next = detectChartFromDocument(document);
    if (
      next &&
      (`${next.exchange}:${next.symbol}:${next.interval}` !== lastContextKey || !currentForecast)
    ) {
      void evaluateCurrentChart(true);
    }
  }, 450);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_ACTIVE_STATE") {
    sendResponse({ context: currentContext, forecast: currentForecast });
    return true;
  }
  if (message?.type === "TOGGLE_OVERLAY") {
    settings.overlayEnabled = Boolean(message.enabled);
    overlay.setVisible(settings.overlayEnabled);
    sendResponse({ ok: true });
    return true;
  }
  return false;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings?.newValue) {
    settings = { ...DEFAULT_SETTINGS, ...changes.settings.newValue };
    overlay.setVisible(settings.overlayEnabled);
    scheduleRefreshLoop();
    void evaluateCurrentChart(true);
  }
});

void loadSettings().then(() => {
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  scheduleRefreshLoop();
  void evaluateCurrentChart(true);
});
