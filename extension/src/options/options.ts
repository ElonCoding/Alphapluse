import { BUILTIN_INDICATOR_DEFS } from "../engine/consensus.ts";
import {
  buildOriginPattern,
  DEFAULT_ENABLED_PLATFORMS,
  normalizeCustomDomain,
  SUPPORTED_PLATFORMS
} from "../engine/platforms.ts";
import {
  DEFAULT_ENABLED_INDICATORS,
  DEFAULT_SETTINGS,
  type CustomIndicatorConfig,
  type CustomIndicatorType,
  type ExtensionSettings,
  type TimeframeMode,
  type TradingStyle
} from "../types/market.ts";

const form = document.getElementById("settings-form") as HTMLFormElement;
const tradingStyleEl = document.getElementById("tradingStyle") as HTMLSelectElement;
const timeframeModeEl = document.getElementById("timeframeMode") as HTMLSelectElement;
const preferredTimeframeEl = document.getElementById("preferredTimeframe") as HTMLSelectElement;
const overlayEnabledEl = document.getElementById("overlayEnabled") as HTMLInputElement;
const showTechnicalDetailsEl = document.getElementById("showTechnicalDetails") as HTMLInputElement;
const preferPublicFeedEl = document.getElementById("preferPublicFeed") as HTMLInputElement;
const abstainThresholdEl = document.getElementById("abstainThreshold") as HTMLInputElement;
const abstainValEl = document.getElementById("abstainVal")!;
const consensusMajorityEl = document.getElementById("consensusMajorityRatio") as HTMLInputElement;
const majorityValEl = document.getElementById("majorityVal")!;
const refreshIntervalSecEl = document.getElementById("refreshIntervalSec") as HTMLInputElement;
const activeIndCountEl = document.getElementById("active-ind-count")!;
const builtinListEl = document.getElementById("builtin-indicators-list")!;
const customListEl = document.getElementById("custom-indicators-list")!;
const customNameEl = document.getElementById("custom-name") as HTMLInputElement;
const customTypeEl = document.getElementById("custom-type") as HTMLSelectElement;
const customPeriodEl = document.getElementById("custom-period") as HTMLInputElement;
const customSlowPeriodEl = document.getElementById("custom-slow-period") as HTMLInputElement;
const btnAddCustom = document.getElementById("btn-add-custom")!;
const btnDefault15 = document.getElementById("btn-default-15")!;
const btnEnableAll = document.getElementById("btn-enable-all")!;
const btnClearAll = document.getElementById("btn-clear-all")!;
const activePlatformCountEl = document.getElementById("active-platform-count")!;
const platformsListEl = document.getElementById("platforms-list")!;
const btnPlatformsAll = document.getElementById("btn-platforms-all")!;
const btnPlatformsClear = document.getElementById("btn-platforms-clear")!;
const customDomainInputEl = document.getElementById("custom-domain-input") as HTMLInputElement;
const btnAddCustomDomain = document.getElementById("btn-add-custom-domain")!;
const customDomainsListEl = document.getElementById("custom-domains-list")!;
const resetBtn = document.getElementById("reset-btn")!;
const statusMsgEl = document.getElementById("status-msg")!;

let selectedBuiltin = new Set<string>(DEFAULT_ENABLED_INDICATORS);
let customIndicators: CustomIndicatorConfig[] = [];
let selectedPlatforms = new Set<string>(DEFAULT_ENABLED_PLATFORMS);
let customPlatformDomains: string[] = [];

function updateActiveCount(): void {
  const customEnabled = customIndicators.filter((c) => c.enabled).length;
  activeIndCountEl.textContent = String(selectedBuiltin.size + customEnabled);
}

function syncSlowPeriodVisibility(): void {
  const isCross = customTypeEl.value === "ema_cross" || customTypeEl.value === "sma_cross";
  customSlowPeriodEl.style.display = isCross ? "inline-block" : "none";
}

function updateActivePlatformCount(): void {
  activePlatformCountEl.textContent = String(selectedPlatforms.size);
}

function renderPlatforms(): void {
  platformsListEl.replaceChildren();
  for (const p of SUPPORTED_PLATFORMS) {
    const label = document.createElement("label");
    label.className = "ind-item";
    label.title = p.domains.join(", ");

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = selectedPlatforms.has(p.id);
    cb.addEventListener("change", () => {
      if (cb.checked) selectedPlatforms.add(p.id);
      else selectedPlatforms.delete(p.id);
      updateActivePlatformCount();
    });

    const textWrap = document.createElement("div");
    textWrap.className = "ind-text";
    const nameRow = document.createElement("div");
    nameRow.className = "ind-name-row";
    const nameSpan = document.createElement("span");
    nameSpan.className = "ind-name";
    nameSpan.textContent = p.name;
    const catSpan = document.createElement("span");
    catSpan.className = "ind-cat";
    catSpan.textContent = p.category;
    nameRow.append(nameSpan, catSpan);

    const descSpan = document.createElement("div");
    descSpan.className = "ind-desc";
    descSpan.textContent = p.domains.join(" · ");

    textWrap.append(nameRow, descSpan);
    label.append(cb, textWrap);
    platformsListEl.appendChild(label);
  }
  updateActivePlatformCount();
}

function renderBuiltinIndicators(): void {
  builtinListEl.replaceChildren();
  for (const def of BUILTIN_INDICATOR_DEFS) {
    const label = document.createElement("label");
    label.className = "ind-item";
    label.title = def.description;

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = selectedBuiltin.has(def.id);
    cb.addEventListener("change", () => {
      if (cb.checked) selectedBuiltin.add(def.id);
      else selectedBuiltin.delete(def.id);
      updateActiveCount();
    });

    const textWrap = document.createElement("div");
    textWrap.className = "ind-text";
    const nameRow = document.createElement("div");
    nameRow.className = "ind-name-row";
    const nameSpan = document.createElement("span");
    nameSpan.className = "ind-name";
    nameSpan.textContent = def.name;
    const catSpan = document.createElement("span");
    catSpan.className = "ind-cat";
    catSpan.textContent = def.category;
    nameRow.append(nameSpan, catSpan);

    const descSpan = document.createElement("div");
    descSpan.className = "ind-desc";
    descSpan.textContent = def.description;

    textWrap.append(nameRow, descSpan);
    label.append(cb, textWrap);
    builtinListEl.appendChild(label);
  }
  updateActiveCount();
}

function renderCustomIndicators(): void {
  customListEl.replaceChildren();
  if (customIndicators.length === 0) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "No custom indicators added yet. Use the builder above to add any number of custom indicators.";
    customListEl.appendChild(empty);
    updateActiveCount();
    return;
  }

  for (const item of customIndicators) {
    const row = document.createElement("div");
    row.className = "custom-row";

    const left = document.createElement("label");
    left.className = "custom-left";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = item.enabled;
    cb.addEventListener("change", () => {
      item.enabled = cb.checked;
      updateActiveCount();
    });

    const title = document.createElement("span");
    const periodLabel =
      item.type === "ema_cross" || item.type === "sma_cross"
        ? `${item.period}/${item.slowPeriod ?? item.period * 2}`
        : String(item.period);
    title.textContent = `${item.name} (${item.type.toUpperCase()} · ${periodLabel})`;
    left.append(cb, title);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-xs btn-danger";
    delBtn.textContent = "Remove";
    delBtn.addEventListener("click", () => {
      customIndicators = customIndicators.filter((c) => c.id !== item.id);
      renderCustomIndicators();
    });

    row.append(left, delBtn);
    customListEl.appendChild(row);
  }
  updateActiveCount();
}

function applyToForm(s: ExtensionSettings): void {
  tradingStyleEl.value = s.tradingStyle ?? "intraday";
  timeframeModeEl.value = s.timeframeMode ?? "chart_sync";
  preferredTimeframeEl.value = s.preferredTimeframe ?? "15m";
  overlayEnabledEl.checked = s.overlayEnabled;
  showTechnicalDetailsEl.checked = Boolean(s.showTechnicalDetails);
  preferPublicFeedEl.checked = s.preferPublicFeed;
  abstainThresholdEl.value = String(s.abstainThreshold);
  abstainValEl.textContent = `${Math.round(s.abstainThreshold * 100)}%`;
  const maj = s.consensusMajorityRatio ?? 0.5;
  consensusMajorityEl.value = String(maj);
  majorityValEl.textContent = `${Math.round(maj * 100)}%`;
  refreshIntervalSecEl.value = String(s.refreshIntervalSec);

  selectedBuiltin = new Set(
    Array.isArray(s.enabledIndicators)
      ? s.enabledIndicators
      : DEFAULT_ENABLED_INDICATORS
  );
  customIndicators = (s.customIndicators ?? []).map((c) => ({ ...c }));
  selectedPlatforms = new Set(
    Array.isArray(s.enabledPlatforms)
      ? s.enabledPlatforms
      : DEFAULT_ENABLED_PLATFORMS
  );

  renderBuiltinIndicators();
  renderCustomIndicators();
  renderPlatforms();
  customPlatformDomains = Array.isArray(s.customPlatformDomains) ? [...s.customPlatformDomains] : [];
  renderCustomDomains();
}

function renderCustomDomains(): void {
  customDomainsListEl.replaceChildren();
  if (customPlatformDomains.length === 0) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "No custom sites added yet. You can also click the AlphaPulse icon on any trading site to run it immediately.";
    customDomainsListEl.appendChild(empty);
    return;
  }
  for (const domain of customPlatformDomains) {
    const row = document.createElement("div");
    row.className = "custom-row";
    const info = document.createElement("span");
    info.textContent = domain;
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-xs btn-danger";
    delBtn.textContent = "Remove";
    delBtn.addEventListener("click", () => {
      customPlatformDomains = customPlatformDomains.filter((d) => d !== domain);
      renderCustomDomains();
    });
    row.append(info, delBtn);
    customDomainsListEl.appendChild(row);
  }
}

abstainThresholdEl.addEventListener("input", () => {
  abstainValEl.textContent = `${Math.round(Number(abstainThresholdEl.value) * 100)}%`;
});

consensusMajorityEl.addEventListener("input", () => {
  majorityValEl.textContent = `${Math.round(Number(consensusMajorityEl.value) * 100)}%`;
});

customTypeEl.addEventListener("change", syncSlowPeriodVisibility);
syncSlowPeriodVisibility();

btnDefault15.addEventListener("click", () => {
  selectedBuiltin = new Set(DEFAULT_ENABLED_INDICATORS);
  renderBuiltinIndicators();
});

btnEnableAll.addEventListener("click", () => {
  selectedBuiltin = new Set(BUILTIN_INDICATOR_DEFS.map((d) => d.id));
  renderBuiltinIndicators();
});

btnClearAll.addEventListener("click", () => {
  selectedBuiltin.clear();
  renderBuiltinIndicators();
});

btnPlatformsAll.addEventListener("click", () => {
  selectedPlatforms = new Set(DEFAULT_ENABLED_PLATFORMS);
  renderPlatforms();
});

btnPlatformsClear.addEventListener("click", () => {
  selectedPlatforms.clear();
  renderPlatforms();
});

btnAddCustomDomain.addEventListener("click", async () => {
  const domain = normalizeCustomDomain(customDomainInputEl.value);
  if (!domain) {
    statusMsgEl.textContent = "Enter a valid domain (e.g. app.hyperliquid.xyz).";
    return;
  }
  const pattern = buildOriginPattern(domain);
  let granted = false;
  try {
    granted = await chrome.permissions.request({ origins: [pattern] });
  } catch {
    granted = false;
  }
  if (!granted) {
    statusMsgEl.textContent = `Permission not granted for ${domain}.`;
    return;
  }
  if (!customPlatformDomains.includes(domain)) {
    customPlatformDomains.push(domain);
    renderCustomDomains();
  }
  customDomainInputEl.value = "";
  statusMsgEl.textContent = `Enabled ${domain} (click Save Settings to persist).`;
});

btnAddCustom.addEventListener("click", () => {
  const type = customTypeEl.value as CustomIndicatorType;
  const period = Math.max(2, Math.min(200, Math.round(Number(customPeriodEl.value) || 14)));
  const slowPeriod = Math.max(period + 1, Math.min(300, Math.round(Number(customSlowPeriodEl.value) || period * 2)));
  const rawName = customNameEl.value.trim();
  const autoName =
    type === "ema_cross" || type === "sma_cross"
      ? `${type === "ema_cross" ? "EMA" : "SMA"} (${period}/${slowPeriod})`
      : `${type.toUpperCase()} (${period})`;

  customIndicators.push({
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: rawName || autoName,
    type,
    period,
    slowPeriod: type === "ema_cross" || type === "sma_cross" ? slowPeriod : undefined,
    enabled: true
  });
  customNameEl.value = "";
  renderCustomIndicators();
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
    consensusMajorityRatio: Math.min(0.85, Math.max(0.45, Number(consensusMajorityEl.value))),
    refreshIntervalSec: Math.min(300, Math.max(10, Number(refreshIntervalSecEl.value) || 15)),
    overlayPosition: existing.overlayPosition ?? null,
    enabledIndicators: Array.from(selectedBuiltin),
    customIndicators: [...customIndicators],
    tradingStyle: tradingStyleEl.value as TradingStyle,
    timeframeMode: timeframeModeEl.value as TimeframeMode,
    preferredTimeframe: preferredTimeframeEl.value,
    tradingProfileConfirmed: true,
    enabledPlatforms: Array.from(selectedPlatforms),
    customPlatformDomains: [...customPlatformDomains]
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
