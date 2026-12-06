# AlphaPulse

**Free, open-source quantitative market intelligence & TradingView directional overlay.**

AlphaPulse automatically detects the active chart on TradingView (symbol, exchange, timeframe, and price), computes leakage-safe technical/quantitative features in the browser, and renders a non-intrusive floating HUD overlay showing directional probabilities (`UP` / `DOWN` / `NEUTRAL`) with explicit confidence, abstention, and data-coverage metadata.

**100% free of cost. Zero paid APIs. Zero API keys required.**

---

## Key Features

- **TradingView Chart Auto-Detection:** Automatically reads active symbol, exchange, interval, and price from TradingView's URL, title, and DOM (including SPA symbol/timeframe switches).
- **Floating HUD Overlay:** Draggable, collapsible dark-mode overlay injected directly onto TradingView charts showing directional bias, `P(UP) / P(DOWN) / P(FLAT)` bar, market regime, and top 3 contributing feature drivers.
- **Zero-Cost Client-Side AI/ML Engine:**
  - Uses unauthenticated public Binance Spot REST klines for crypto pairs (`BTCUSDT`, `ETHUSDT`, `SOLUSDT`, etc.).
  - Gracefully falls back to live TradingView DOM price observation for non-crypto symbols without paid feeds.
  - Runs all feature extraction and calibrated 3-class softmax inference locally in the browser.
- **Honest Abstention:** Explicitly outputs `NEUTRAL / ABSTAIN` when directional edge is below threshold, data is stale, or finalized candles are insufficient.
- **Local Research Pipeline (`research/`):** Zero-dependency Python feature builder, purged walk-forward validator with leakage detection, and JSON weight exporter for updating extension model weights.

---

## Repository Structure

```text
Alphapulse/
├── Docs/                    # PRD, TRD, SRS, DB schema, API contracts, ADRs
├── extension/               # Manifest V3 browser extension (Chrome / Edge / Firefox)
│   ├── src/
│   │   ├── background/      # MV3 service worker (free kline fetch + inference + badge)
│   │   ├── content/         # TradingView detector + floating HUD overlay
│   │   ├── engine/          # Indicators, feature extractor, ML model, weights.json
│   │   ├── options/         # Extension settings page
│   │   ├── popup/           # Toolbar popup UI
│   │   └── types/           # Canonical TypeScript market & forecast types
│   └── tests/               # Node unit test suite
├── research/                # Local Python research, walk-forward validation & weight export
│   ├── alphapulse_research/
│   └── tests/               # Python unittest suite (including leakage tests)
└── package.json             # Root build & test scripts
```

---

## Quick Start

### 1. Build & Load the Browser Extension

```bash
npm --prefix extension install
npm run build:ext
```

Then in Chrome / Edge / Brave:
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select `extension/dist/`
4. Open [TradingView](https://www.tradingview.com/chart/) — the AlphaPulse overlay will appear automatically.

### 2. Run All Tests

```bash
npm run typecheck:ext
npm test
```

---

## Disclaimer

AlphaPulse is open-source quantitative research software. Forecasts are uncertain probability estimates, not guarantees or financial advice. No live brokerage execution is included.
