import { isSilverSymbol } from "../engine/consensus.ts";
import { DomPriceBuffer, fetchPublicCandles } from "../engine/dataSource.ts";
import { extractFeatures } from "../engine/features.ts";
import { predictDirection } from "../engine/model.ts";
import {
  buildOriginPattern,
  DEFAULT_ENABLED_PLATFORMS,
  normalizeCustomDomain
} from "../engine/platforms.ts";
import { appendReadingRecord, createReadingRecord } from "../engine/recorder.ts";
import { resolveEffectiveInterval, resolveTradingCalibration } from "../engine/tradingProfile.ts";
import {
  DEFAULT_ENABLED_INDICATORS,
  DEFAULT_SETTINGS,
  type Candle,
  type ChartContext,
  type ExtensionSettings,
  type ForecastResult,
  type RecordedReading
} from "../types/market.ts";

const domBuffer = new DomPriceBuffer();
let hydrationPromise: Promise<void> | null = null;

async function ensureDomBufferHydrated(): Promise<void> {
  if (!hydrationPromise) {
    hydrationPromise = chrome.storage.local
      .get(["domBufferState"])
      .then((res) => {
        if (res.domBufferState) {
          domBuffer.importState(res.domBufferState as Record<string, Candle[]>);
        }
      })
      .catch(() => {
        // Ignore storage read errors
      });
  }
  await hydrationPromise;
}

async function getSettings(): Promise<ExtensionSettings> {
  try {
    const res = await chrome.storage.local.get(["settings"]);
    return { ...DEFAULT_SETTINGS, ...(res.settings ?? {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function updateBadge(forecast: ForecastResult, tabId?: number): void {
  const text =
    forecast.signal === "UP" ? "UP" : forecast.signal === "DOWN" ? "DN" : "--";
  const color =
    forecast.signal === "UP"
      ? "#10b981"
      : forecast.signal === "DOWN"
      ? "#f43f5e"
      : "#64748b";

  try {
    void chrome.action.setBadgeText({ text, tabId });
    void chrome.action.setBadgeBackgroundColor({ color, tabId });
  } catch {
    // Ignore badge errors in headless/test environments
  }
}

async function getRecordings(): Promise<RecordedReading[]> {
  try {
    const res = await chrome.storage.local.get(["signalRecordings"]);
    return Array.isArray(res.signalRecordings) ? (res.signalRecordings as RecordedReading[]) : [];
  } catch {
    return [];
  }
}

async function saveRecordings(recordings: RecordedReading[]): Promise<void> {
  try {
    await chrome.storage.local.set({ signalRecordings: recordings });
  } catch {
    // Ignore storage write errors
  }
}

async function handleAnalyzeChart(ctx: ChartContext, tabId?: number): Promise<ForecastResult> {
  await ensureDomBufferHydrated();
  const settings = await getSettings();
  const enabledIndicators = Array.isArray(settings.enabledIndicators)
    ? settings.enabledIndicators
    : DEFAULT_ENABLED_INDICATORS;
  const calibration = resolveTradingCalibration(settings);
  const { interval: effectiveInterval, mode: timeframeMode } = resolveEffectiveInterval(
    ctx.interval,
    settings
  );

  const needSilver =
    settings.preferPublicFeed &&
    enabledIndicators.includes("silverCorr") &&
    !isSilverSymbol(ctx.symbol);

  const [fetched, silverFetched] = await Promise.all([
    fetchPublicCandles({
      symbol: ctx.symbol,
      exchange: ctx.exchange,
      interval: effectiveInterval,
      lastPrice: ctx.lastPrice,
      preferPublicFeed: settings.preferPublicFeed,
      domBuffer
    }),
    needSilver
      ? fetchPublicCandles({
          symbol: "SILVER",
          exchange: "COMEX",
          interval: effectiveInterval,
          lastPrice: null,
          preferPublicFeed: true,
          domBuffer: new DomPriceBuffer()
        }).catch(() => null)
      : Promise.resolve(null)
  ]);

  if (fetched.dataSource === "dom_fallback") {
    if (settings.preferPublicFeed) {
      console.warn(
        `[AlphaPulse] Public feed unavailable for ${ctx.exchange}:${ctx.symbol} (${effectiveInterval}); using dom_fallback (${fetched.candles.length} bars).`
      );
    }
    try {
      await chrome.storage.local.set({ domBufferState: domBuffer.exportState() });
    } catch {
      // Ignore storage write errors
    }
  }

  const features = extractFeatures(fetched.candles);
  const lastCandle = fetched.candles[fetched.candles.length - 1] ?? null;

  const forecast = predictDirection({
    symbol: ctx.symbol,
    exchange: ctx.exchange,
    interval: effectiveInterval,
    features,
    candles: fetched.candles,
    silverCandles: silverFetched?.candles ?? null,
    enabledIndicators,
    customIndicators: settings.customIndicators ?? [],
    consensusMajorityRatio: calibration.consensusMajorityRatio,
    candleCount: fetched.candles.length,
    lastCandleTime: lastCandle ? lastCandle.closeTime : null,
    freshnessMs: fetched.freshnessMs,
    dataSource: fetched.dataSource,
    dataQuality: fetched.dataQuality,
    abstainThreshold: calibration.abstainThreshold,
    minMargin: calibration.minMargin,
    tradingStyle: calibration.tradingStyle,
    timeframeMode,
    horizonLabel: calibration.horizonLabel,
    liveChartPrice: ctx.lastPrice
  });

  if (ctx.platformId) forecast.platformId = ctx.platformId;
  if (ctx.platformName) forecast.platformName = ctx.platformName;

  if (settings.tradingProfileConfirmed) {
    updateBadge(forecast, tabId);
  }
  try {
    await chrome.storage.local.set({ lastForecast: forecast, lastContext: ctx });
  } catch {
    // Ignore storage write errors
  }

  if (
    settings.tradingProfileConfirmed &&
    forecast.dataQuality !== "insufficient" &&
    forecast.dataQuality !== "stale"
  ) {
    const existingRecordings = await getRecordings();
    const record = createReadingRecord(forecast, calibration.tradingStyle);
    const { recordings, added } = appendReadingRecord(existingRecordings, record);
    if (added) {
      await saveRecordings(recordings);
    }
  }

  return forecast;
}

const CUSTOM_SCRIPTS_ID = "alphapulse-custom-platforms";

async function syncCustomPlatformScripts(domains?: string[]): Promise<void> {
  if (!chrome.scripting?.registerContentScripts) return;
  try {
    const rawList = Array.isArray(domains) ? domains : (await getSettings()).customPlatformDomains ?? [];
    const matches: string[] = [];
    for (const item of rawList) {
      const normalized = normalizeCustomDomain(item);
      if (!normalized) continue;
      const pattern = buildOriginPattern(normalized);
      const granted = await chrome.permissions
        .contains({ origins: [pattern] })
        .catch(() => false);
      if (granted) {
        matches.push(pattern);
      }
    }

    await chrome.scripting
      .unregisterContentScripts({ ids: [CUSTOM_SCRIPTS_ID] })
      .catch(() => undefined);

    if (matches.length > 0) {
      await chrome.scripting.registerContentScripts([
        {
          id: CUSTOM_SCRIPTS_ID,
          matches,
          js: ["content/index.js"],
          css: ["content/overlay.css"],
          runAt: "document_idle"
        }
      ]);
    }
  } catch {
    // Ignore scripting registration errors in restricted contexts
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  void chrome.storage.local.get(["settings"]).then(async (res) => {
    if (!res.settings) {
      await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
    } else if (details.reason === "update") {
      const existing = res.settings as ExtensionSettings;
      if (Array.isArray(existing.enabledPlatforms) && existing.enabledPlatforms.length > 0) {
        const merged = Array.from(
          new Set([...existing.enabledPlatforms, ...DEFAULT_ENABLED_PLATFORMS])
        );
        if (merged.length !== existing.enabledPlatforms.length) {
          await chrome.storage.local.set({
            settings: { ...existing, enabledPlatforms: merged }
          });
        }
      }
    }
    await syncCustomPlatformScripts(
      (res.settings as ExtensionSettings | undefined)?.customPlatformDomains
    );
  });
});

chrome.runtime.onStartup?.addListener(() => {
  void syncCustomPlatformScripts();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings?.newValue) {
    const next = changes.settings.newValue as ExtensionSettings;
    const prev = changes.settings.oldValue as ExtensionSettings | undefined;
    if (
      JSON.stringify(prev?.customPlatformDomains ?? []) !==
      JSON.stringify(next.customPlatformDomains ?? [])
    ) {
      void syncCustomPlatformScripts(next.customPlatformDomains);
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "ANALYZE_CHART" && message.payload) {
    void handleAnalyzeChart(message.payload as ChartContext, sender.tab?.id)
      .then((forecast) => sendResponse({ forecast }))
      .catch((err) => sendResponse({ error: String(err) }));
    return true;
  }
  if (message?.type === "OPEN_OPTIONS") {
    void chrome.runtime.openOptionsPage().catch(() => undefined);
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type === "GET_RECORDINGS") {
    void getRecordings().then((recordings) => sendResponse({ recordings }));
    return true;
  }
  if (message?.type === "CLEAR_RECORDINGS") {
    void saveRecordings([]).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === "RECORD_NOW" && message.payload) {
    const forecast = message.payload as ForecastResult;
    void getRecordings().then(async (existing) => {
      const record = createReadingRecord(forecast);
      const { recordings } = appendReadingRecord(existing, record, { force: true });
      await saveRecordings(recordings);
      sendResponse({ recordings });
    });
    return true;
  }
  return false;
});
