import { DEFAULT_SETTINGS, type ChartContext, type ExtensionSettings, type ForecastResult } from "../types/market.ts";

const chartMetaEl = document.getElementById("chart-meta")!;
const signalTextEl = document.getElementById("signal-text")!;
const confidenceTextEl = document.getElementById("confidence-text")!;
const probTextEl = document.getElementById("prob-text")!;
const sourceTextEl = document.getElementById("source-text")!;
const toggleOverlayEl = document.getElementById("toggle-overlay") as HTMLInputElement;
const openTvBtn = document.getElementById("open-tv")!;
const openOptionsBtn = document.getElementById("open-options")!;

function renderState(context: ChartContext | null, forecast: ForecastResult | null): void {
  if (context) {
    chartMetaEl.textContent = `${context.symbol} · ${context.interval} (${context.exchange})`;
  } else if (forecast) {
    chartMetaEl.textContent = `${forecast.symbol} · ${forecast.interval} (${forecast.exchange})`;
  } else {
    chartMetaEl.textContent = "Open a TradingView chart to auto-detect.";
  }

  if (!forecast) {
    signalTextEl.textContent = "--";
    signalTextEl.className = "signal-neutral";
    confidenceTextEl.textContent = "--";
    probTextEl.textContent = "Probabilities: --";
    sourceTextEl.textContent = "Source: waiting";
    return;
  }

  signalTextEl.textContent =
    forecast.signal === "UP"
      ? "▲ UP"
      : forecast.signal === "DOWN"
      ? "▼ DOWN"
      : "◆ NEUTRAL";

  signalTextEl.className =
    forecast.signal === "UP"
      ? "signal-up"
      : forecast.signal === "DOWN"
      ? "signal-down"
      : "signal-neutral";

  confidenceTextEl.textContent = forecast.abstained
    ? "ABSTAIN"
    : `${(forecast.confidence * 100).toFixed(1)}%`;

  probTextEl.textContent = `Up ${(forecast.probabilities.up * 100).toFixed(0)}% · Flat ${(forecast.probabilities.flat * 100).toFixed(0)}% · Down ${(forecast.probabilities.down * 100).toFixed(0)}%`;
  sourceTextEl.textContent = `Source: ${forecast.dataSource} (${forecast.dataQuality}) · v${forecast.modelVersion}`;
}

async function init(): Promise<void> {
  const stored = await chrome.storage.local.get(["settings", "lastForecast", "lastContext"]);
  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  toggleOverlayEl.checked = settings.overlayEnabled;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id && tab.url?.includes("tradingview.com")) {
    try {
      const res = (await chrome.tabs.sendMessage(tab.id, { type: "GET_ACTIVE_STATE" })) as {
        context?: ChartContext | null;
        forecast?: ForecastResult | null;
      };
      if (res) {
        renderState(res.context ?? null, res.forecast ?? null);
        return;
      }
    } catch {
      // Fall back to storage
    }
  }

  renderState(
    (stored.lastContext as ChartContext | undefined) ?? null,
    (stored.lastForecast as ForecastResult | undefined) ?? null
  );
}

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

openTvBtn.addEventListener("click", () => {
  void chrome.tabs.create({ url: "https://www.tradingview.com/chart/" });
});

openOptionsBtn.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

void init();
