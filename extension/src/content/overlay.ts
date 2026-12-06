import type { ChartContext, ForecastResult } from "../types/market.ts";

export interface OverlayController {
  render(
    context: ChartContext | null,
    forecast: ForecastResult | null,
    loading?: boolean,
    errorMsg?: string | null
  ): void;
  setVisible(visible: boolean): void;
  setPosition(pos: { x: number; y: number } | null): void;
  destroy(): void;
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

export function createOverlay(options: {
  onRefresh: () => void;
  onPositionSave?: (pos: { x: number; y: number }) => void;
}): OverlayController {
  const existing = document.getElementById("alphapulse-hud");
  if (existing) existing.remove();

  const root = el("div");
  root.id = "alphapulse-hud";

  const header = el("div", "ap-header");
  const brand = el("div", "ap-brand");
  const dot = el("span", "ap-dot");
  const title = el("span", undefined, "AlphaPulse");
  brand.append(dot, title);

  const actions = el("div", "ap-header-actions");
  const refreshBtn = el("button", "ap-icon-btn", "↻");
  refreshBtn.title = "Refresh forecast";
  refreshBtn.type = "button";
  refreshBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    options.onRefresh();
  });

  const collapseBtn = el("button", "ap-icon-btn", "−");
  collapseBtn.title = "Collapse/Expand";
  collapseBtn.type = "button";
  collapseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const collapsed = root.classList.toggle("ap-collapsed");
    collapseBtn.textContent = collapsed ? "+" : "−";
  });

  actions.append(refreshBtn, collapseBtn);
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

  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const x = Math.max(8, Math.min(window.innerWidth - root.offsetWidth - 8, e.clientX - offsetX));
    const y = Math.max(8, Math.min(window.innerHeight - root.offsetHeight - 8, e.clientY - offsetY));
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
    root.style.right = "auto";
  });

  window.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    if (options.onPositionSave) {
      const rect = root.getBoundingClientRect();
      options.onPositionSave({ x: rect.left, y: rect.top });
    }
  });

  function render(
    context: ChartContext | null,
    forecast: ForecastResult | null,
    loading = false,
    errorMsg: string | null = null
  ): void {
    body.replaceChildren();

    if (!context) {
      body.appendChild(
        el("div", "ap-note", "Waiting for TradingView chart symbol...")
      );
      return;
    }

    const meta = el("div", "ap-chart-meta");
    meta.append(
      el("span", "ap-symbol-tag", `${context.symbol} · ${context.interval}`),
      el("span", undefined, context.exchange)
    );
    body.appendChild(meta);

    if (loading) {
      body.appendChild(el("div", "ap-note", "Analyzing finalized candles..."));
      return;
    }

    if (!forecast) {
      body.appendChild(
        el("div", "ap-note", errorMsg || "Forecast unavailable. Click ↻ to retry.")
      );
      return;
    }

    const card = el("div", "ap-signal-card");
    const sigClass =
      forecast.signal === "UP"
        ? "ap-signal-badge ap-signal-up"
        : forecast.signal === "DOWN"
        ? "ap-signal-badge ap-signal-down"
        : "ap-signal-badge ap-signal-neutral";
    const sigText =
      forecast.signal === "UP"
        ? "▲ UP"
        : forecast.signal === "DOWN"
        ? "▼ DOWN"
        : "◆ NEUTRAL";

    const confWrap = el("div", "ap-conf-wrap");
    const confVal = forecast.abstained
      ? "ABSTAIN"
      : `${(forecast.confidence * 100).toFixed(1)}%`;
    confWrap.append(
      el("div", "ap-conf-val", confVal),
      el("div", "ap-conf-sub", forecast.regime.replace(/_/g, " "))
    );
    card.append(el("div", sigClass, sigText), confWrap);
    body.appendChild(card);

    // Probability distribution bar
    const bar = el("div", "ap-prob-bar");
    const pUp = el("div", "ap-prob-up");
    pUp.style.width = `${(forecast.probabilities.up * 100).toFixed(1)}%`;
    const pFlat = el("div", "ap-prob-flat");
    pFlat.style.width = `${(forecast.probabilities.flat * 100).toFixed(1)}%`;
    const pDown = el("div", "ap-prob-down");
    pDown.style.width = `${(forecast.probabilities.down * 100).toFixed(1)}%`;
    bar.append(pUp, pFlat, pDown);

    const labels = el("div", "ap-prob-labels");
    labels.append(
      el("span", undefined, `Up ${(forecast.probabilities.up * 100).toFixed(0)}%`),
      el("span", undefined, `Flat ${(forecast.probabilities.flat * 100).toFixed(0)}%`),
      el("span", undefined, `Down ${(forecast.probabilities.down * 100).toFixed(0)}%`)
    );
    body.append(bar, labels);

    if (forecast.abstainReason) {
      body.appendChild(el("div", "ap-note", forecast.abstainReason));
    }

    if (forecast.contributions.length > 0) {
      const drivers = el("div", "ap-drivers");
      for (const c of forecast.contributions) {
        const row = el("div", "ap-driver-row");
        const impactCls =
          c.impact === "bullish"
            ? "ap-driver-bull"
            : c.impact === "bearish"
            ? "ap-driver-bear"
            : "ap-driver-neut";
        row.append(
          el("span", "ap-driver-name", c.label),
          el("span", impactCls, c.impact.toUpperCase())
        );
        drivers.appendChild(row);
      }
      body.appendChild(drivers);
    }

    const footer = el("div", "ap-footer");
    footer.append(
      el("span", undefined, `${forecast.dataSource} · ${forecast.dataQuality}`),
      el("span", undefined, `v${forecast.modelVersion} · Research only`)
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
    const maxW = Math.max(8, (window.innerWidth || 1200) - (root.offsetWidth || 268) - 8);
    const maxH = Math.max(8, (window.innerHeight || 800) - (root.offsetHeight || 160) - 8);
    const x = Math.max(8, Math.min(maxW, pos.x));
    const y = Math.max(8, Math.min(maxH, pos.y));
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
    root.style.right = "auto";
  }

  function destroy(): void {
    root.remove();
  }

  return { render, setVisible, setPosition, destroy };
}
