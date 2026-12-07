import { DEFAULT_SETTINGS, type ExtensionSettings } from "../types/market.ts";

const form = document.getElementById("settings-form") as HTMLFormElement;
const overlayEnabledEl = document.getElementById("overlayEnabled") as HTMLInputElement;
const showTechnicalDetailsEl = document.getElementById("showTechnicalDetails") as HTMLInputElement;
const preferPublicFeedEl = document.getElementById("preferPublicFeed") as HTMLInputElement;
const abstainThresholdEl = document.getElementById("abstainThreshold") as HTMLInputElement;
const abstainValEl = document.getElementById("abstainVal")!;
const refreshIntervalSecEl = document.getElementById("refreshIntervalSec") as HTMLInputElement;
const resetBtn = document.getElementById("reset-btn")!;
const statusMsgEl = document.getElementById("status-msg")!;

function applyToForm(s: ExtensionSettings): void {
  overlayEnabledEl.checked = s.overlayEnabled;
  showTechnicalDetailsEl.checked = Boolean(s.showTechnicalDetails);
  preferPublicFeedEl.checked = s.preferPublicFeed;
  abstainThresholdEl.value = String(s.abstainThreshold);
  abstainValEl.textContent = `${Math.round(s.abstainThreshold * 100)}%`;
  refreshIntervalSecEl.value = String(s.refreshIntervalSec);
}

abstainThresholdEl.addEventListener("input", () => {
  abstainValEl.textContent = `${Math.round(Number(abstainThresholdEl.value) * 100)}%`;
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const stored = await chrome.storage.local.get(["settings"]);
  const existing: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  const next: ExtensionSettings = {
    overlayEnabled: overlayEnabledEl.checked,
    showTechnicalDetails: showTechnicalDetailsEl.checked,
    preferPublicFeed: preferPublicFeedEl.checked,
    abstainThreshold: Math.min(0.8, Math.max(0.45, Number(abstainThresholdEl.value))),
    refreshIntervalSec: Math.min(300, Math.max(10, Number(refreshIntervalSecEl.value) || 15)),
    overlayPosition: existing.overlayPosition ?? null
  };
  await chrome.storage.local.set({ settings: next });
  statusMsgEl.textContent = "Saved!";
  setTimeout(() => {
    statusMsgEl.textContent = "";
  }, 2000);
});

resetBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  applyToForm(DEFAULT_SETTINGS);
  statusMsgEl.textContent = "Reset to defaults.";
  setTimeout(() => {
    statusMsgEl.textContent = "";
  }, 2000);
});

void chrome.storage.local.get(["settings"]).then((res) => {
  const s: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(res.settings ?? {}) };
  applyToForm(s);
});
