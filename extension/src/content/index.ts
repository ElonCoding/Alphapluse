import {
  DEFAULT_ENABLED_INDICATORS,
  DEFAULT_SETTINGS,
  type ChartContext,
  type ExtensionSettings,
  type ForecastResult
} from "../types/market.ts";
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
  },
  onPositionSave: (pos) => {
    settings.overlayPosition = pos;
    void chrome.storage.local.set({ settings }).catch(() => undefined);
  },
  onToggleTech: (showTech) => {
    settings.showTechnicalDetails = showTech;
    void chrome.storage.local.set({ settings }).catch(() => undefined);
  },
  onToggleIndicator: async (id, enabled, isCustom) => {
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
    overlay.setIndicatorConfig(
      settings.enabledIndicators ?? DEFAULT_ENABLED_INDICATORS,
      settings.customIndicators ?? []
    );
    await chrome.storage.local.set({ settings }).catch(() => undefined);
    await evaluateCurrentChart(true);
  },
  onRemoveCustomIndicator: async (id) => {
    settings.customIndicators = (settings.customIndicators ?? []).filter((c) => c.id !== id);
    overlay.setIndicatorConfig(
      settings.enabledIndicators ?? DEFAULT_ENABLED_INDICATORS,
      settings.customIndicators ?? []
    );
    await chrome.storage.local.set({ settings }).catch(() => undefined);
    await evaluateCurrentChart(true);
  },
  onOpenOptions: () => {
    void chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" }).catch(() => undefined);
  }
});

async function loadSettings(): Promise<void> {
  try {
    const res = await chrome.storage.local.get(["settings"]);
    if (res.settings) {
      settings = { ...DEFAULT_SETTINGS, ...res.settings };
    }
    overlay.setVisible(settings.overlayEnabled);
    overlay.setPosition(settings.overlayPosition);
    overlay.setTechMode(Boolean(settings.showTechnicalDetails));
    overlay.setIndicatorConfig(
      Array.isArray(settings.enabledIndicators)
        ? settings.enabledIndicators
        : DEFAULT_ENABLED_INDICATORS,
      settings.customIndicators ?? []
    );
  } catch {
    // Ignore storage errors outside extension context
  }
}

async function evaluateCurrentChart(force = false): Promise<void> {
  const ctx = detectChartFromDocument(document);
  currentContext = ctx;

  if (!ctx) {
    lastContextKey = "";
    currentForecast = null;
    overlay.render(null, null, false);
    return;
  }

  const key = `${ctx.exchange}:${ctx.symbol}:${ctx.interval}`;
  if (key !== lastContextKey) {
    lastContextKey = key;
    currentForecast = null;
    overlay.render(ctx, null, true);
  } else if (force || !currentForecast) {
    overlay.render(ctx, currentForecast, true);
  }

  try {
    const response = (await chrome.runtime.sendMessage({
      type: "ANALYZE_CHART",
      payload: ctx
    })) as { forecast?: ForecastResult; error?: string } | undefined;

    if (key !== lastContextKey) {
      return;
    }

    if (response?.forecast) {
      currentForecast = response.forecast;
      overlay.render(ctx, currentForecast, false);
    } else {
      overlay.render(ctx, currentForecast, false, response?.error ?? "No forecast returned.");
    }
  } catch (err) {
    if (key !== lastContextKey) {
      return;
    }
    overlay.render(ctx, currentForecast, false, err instanceof Error ? err.message : "Extension worker unavailable.");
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
  if (message?.type === "REFRESH_CHART") {
    void evaluateCurrentChart(true).then(() => {
      sendResponse({ context: currentContext, forecast: currentForecast });
    });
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

function samePosition(
  a: { x: number; y: number } | null,
  b: { x: number; y: number } | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings?.newValue) {
    const prev = settings;
    const next: ExtensionSettings = { ...DEFAULT_SETTINGS, ...changes.settings.newValue };
    settings = next;

    if (prev.overlayEnabled !== next.overlayEnabled) {
      overlay.setVisible(next.overlayEnabled);
    }
    if (!samePosition(prev.overlayPosition, next.overlayPosition)) {
      overlay.setPosition(next.overlayPosition);
    }
    if (Boolean(prev.showTechnicalDetails) !== Boolean(next.showTechnicalDetails)) {
      overlay.setTechMode(Boolean(next.showTechnicalDetails));
    }
    if (prev.refreshIntervalSec !== next.refreshIntervalSec) {
      scheduleRefreshLoop();
    }
    if (
      prev.abstainThreshold !== next.abstainThreshold ||
      prev.preferPublicFeed !== next.preferPublicFeed ||
      prev.consensusMajorityRatio !== next.consensusMajorityRatio ||
      JSON.stringify(prev.enabledIndicators ?? []) !== JSON.stringify(next.enabledIndicators ?? []) ||
      JSON.stringify(prev.customIndicators ?? []) !== JSON.stringify(next.customIndicators ?? [])
    ) {
      overlay.setIndicatorConfig(
        Array.isArray(next.enabledIndicators)
          ? next.enabledIndicators
          : DEFAULT_ENABLED_INDICATORS,
        next.customIndicators ?? []
      );
      void evaluateCurrentChart(true);
    }
  }
});

void loadSettings().then(() => {
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  scheduleRefreshLoop();
  void evaluateCurrentChart(true);
});
