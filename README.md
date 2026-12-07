# AlphaPulse

**Free, open-source quantitative market intelligence & multi-platform AI directional overlay.**

AlphaPulse is a zero-cost, Manifest V3 browser extension and local Python quantitative research suite. It automatically detects the active chart on TradingView, Binance, Bybit, OKX, Coinbase, Binomo, Yahoo Finance, and 20+ other trading platforms (plus any custom domain), fetches unauthenticated public OHLCV data, runs leakage-safe technical feature extraction and a 3-way hybrid ML/indicator ensemble directly in your browser, and renders a non-intrusive floating HUD overlay with explicit confidence, regime, feature drivers, and honest abstention.

**100% free of cost. Zero paid APIs. Zero API keys required. Zero telemetry.**

---

## Table of Contents

- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Supported Platforms](#supported-platforms)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
- [Architecture Overview](#architecture-overview)
  - [Directory Structure](#directory-structure)
  - [End-to-End Data & Inference Flow](#end-to-end-data--inference-flow)
  - [Core Subsystems Explained](#core-subsystems-explained)
  - [Engineering Blueprint (`Docs/`)](#engineering-blueprint-docs)
- [Configuration & Environment Variables](#configuration--environment-variables)
  - [Local Research Environment (`.env`)](#local-research-environment-env)
  - [Extension Settings (`chrome.storage.local`)](#extension-settings-chromestorage-local)
- [Available Scripts](#available-scripts)
- [Testing & CI](#testing--ci)
- [Deployment & Distribution](#deployment--distribution)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License & Disclaimer](#license--disclaimer)

---

## Key Features

- **Universal Multi-Platform Chart Auto-Detection:** Automatically extracts the active symbol, exchange, interval/timeframe, and live price from URLs, page titles, and DOM selectors across 29 built-in platforms—handling Single-Page Application (SPA) chart switches without page reloads—plus custom user-registered domains and a generic fallback detector.
- **Zero-Cost Public Market Data Waterfall:**
  1. **Binance Public Spot REST** (`api.binance.com` with automatic failover to `data-api.binance.vision`) for crypto pairs (`BTCUSDT`, `ETHUSDT`, `SOLUSDT`, perpetual `.P`/`-SWAP` normalization, etc.).
  2. **Yahoo Finance Public Chart & Search API** (`query1.finance.yahoo.com` with failover to `query2.finance.yahoo.com`) for equities, indices (`SPX`, `NDX`, `NIFTY`, `DAX`), forex pairs (`EURUSD=X`), commodities/futures (`GC=F`, `SI=F`, `CL=F`, `ES=F`), and OTC/broker symbols—including automatic 60m-to-4h bar resampling.
  3. **Live DOM Price Buffer (`DomPriceBuffer`)** fallback that builds time-bucketed OHLCV candles from observed on-screen chart prices when public feeds are unavailable, persisted across service worker restarts.
- **3-Way Hybrid Client-Side AI/ML Engine:**
  - **Calibrated 3-Class Linear Softmax Model** (`alphapulse_logreg_v1`) trained on 10 standardized, leakage-safe features.
  - **Client-Side Euclidean k-Nearest Neighbors (`kNN`)** pattern matcher over up to 180 historical finalized bars (`k=8`, inverse-distance weighted) with strict point-in-time cutoff enforcement.
  - **15-Indicator Consensus Engine + Unlimited Custom Indicators** (including cross-asset Silver `SI=F` correlation alignment) with user-configurable majority ratio.
- **Leakage-Safe & Honest Abstention:** Only finalized candles (`isFinal === true`, minimum 30 bars) are used for feature computation. Explicitly outputs `NEUTRAL` (abstains) when directional probability or margin is below threshold, data is stale, or candle history is insufficient.
- **Trading Style Calibration & Timeframe Modes:** Built-in presets for **Scalping**, **Intraday**, **Swing Trading**, **Position / Long-Term**, and **Custom**, with either **Chart Sync** (follows chart timeframe) or **Locked** (evaluates your preferred timeframe regardless of chart interval).
- **Floating HUD Overlay, Popup, Options & Signal Recorder:** Draggable, collapsible dark-mode HUD with probability bars (`UP` / `DOWN` / `FLAT`), regime badge, top contributing drivers, sparkline price context, and throttled local signal history recording.
- **Zero-Dependency Python Research Pipeline (`research/`):** Pure-Python feature extractor, kNN evaluator, purged chronological walk-forward validator with automated leakage detection, and JSON weight exporter compatible with `extension/src/engine/weights.json`.

---

## Tech Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Extension Runtime** | Chrome / Chromium Manifest V3 | Service worker, content scripts, `chrome.storage.local`, `chrome.scripting` |
| **Extension Language** | TypeScript 5.7+ (`strict: true`) | Type-safe engine, detectors, UI, and tests |
| **Bundler** | esbuild 0.25+ | Fast IIFE bundling of entrypoints to `extension/dist/` (`target: chrome120`) |
| **Extension Testing** | Node.js built-in test runner (`node --test`) | Native TypeScript test execution (`tests/*.test.ts`) |
| **Research Pipeline** | Python 3.11+ (stdlib-only core) | Feature parity, kNN, softmax baseline trainer, purged walk-forward validation |
| **Research Testing** | Python `unittest` | Unit tests + deliberate data-leakage detection tests |
| **CI/CD** | GitHub Actions | Automated typecheck, extension tests, research tests, and build verification |

---

## Supported Platforms

AlphaPulse includes built-in URL/title/DOM detection for **29 platforms** across 5 categories, plus **custom domain registration** (via `chrome.scripting.registerContentScripts` in Options) and a **generic fallback** for unlisted trading sites:

| Category | Built-in Platforms |
| --- | --- |
| **Charting & Options** | TradingView (`tradingview.com`), Binomo (`binomo.com`, `binomo2.com`, `binomo.in`, `binomo.org`), Quotex (`quotex.io`, `qxbroker.com`), Pocket Option (`pocketoption.com`, `po.trade`), Olymp Trade (`olymptrade.com`), IQ Option (`iqoption.com`), Deriv (`deriv.com`, `app.deriv.com`), Investing.com (`investing.com`) |
| **Crypto CEX** | Binance (`binance.com`, `binance.us`), Bybit (`bybit.com`), OKX (`okx.com`), Coinbase (`coinbase.com`), Kraken (`kraken.com`), KuCoin (`kucoin.com`), Bitget (`bitget.com`), Gate.io (`gate.io`), MEXC (`mexc.com`) |
| **DEX / On-Chain** | DEX Screener (`dexscreener.com`), GeckoTerminal (`geckoterminal.com`) |
| **Equities & Macro** | Yahoo Finance (`finance.yahoo.com`), Finviz (`finviz.com`), Barchart (`barchart.com`), Zerodha Kite (`kite.zerodha.com`), Groww (`groww.in`), Upstox (`upstox.com`), Robinhood (`robinhood.com`), Webull (`webull.com`), eToro (`etoro.com`) |
| **Prediction Markets** | Polymarket (`polymarket.com`) |

---

## Prerequisites

- **Node.js** `24+` (or Node `22.6+` with native TypeScript stripping for `node --test tests/*.test.ts`; CI runs Node `24`)
- **npm** (bundled with Node.js)
- **Python** `3.11+` (CI runs Python `3.12`; zero external packages required for core research & tests)
- **Chromium-based browser** (Google Chrome, Microsoft Edge, or Brave) to load the Manifest V3 extension

---

## Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/<your-org>/Alphapulse.git
cd Alphapulse
```

### 2. Install Extension Dependencies

The root `package.json` delegates build and test commands to `extension/`:

```bash
npm --prefix extension install
```

### 3. Typecheck, Test, and Build the Extension

```bash
npm run typecheck:ext
npm test
npm run build:ext
```

Expected build output:

```text
Built AlphaPulse extension into extension/dist/
```

This generates a self-contained Manifest V3 bundle in `extension/dist/` containing:
- `manifest.json`
- `background/service-worker.js`
- `content/index.js` & `content/overlay.css`
- `popup/popup.html`, `popup/popup.css`, `popup/popup.js`
- `options/options.html`, `options/options.css`, `options/options.js`
- `icons/`

### 4. Load the Extension in Chrome / Edge / Brave

1. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
2. Toggle **Developer mode** ON (top-right).
3. Click **Load unpacked** and select the `extension/dist/` folder inside this repository.
4. Open [TradingView](https://www.tradingview.com/chart/) or any supported trading platform.
5. On first launch, choose your **Trading Style** (Scalping, Intraday, Swing, Position, or Custom) in the overlay or popup to confirm your profile and activate live badge & signal recording.

### 5. Optional: Python Research Environment

No `pip install` is required to run the core research modules and unit tests. If you want optional ML dependencies (`numpy`, `lightgbm`, `scikit-learn`, `pytest`) defined in `research/pyproject.toml`:

```bash
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -e "research[dev,ml]"
```

---

## Architecture Overview

### Directory Structure

```text
Alphapulse/
├── .env.example                        # Optional local research env vars
├── .github/workflows/ci.yml            # GitHub Actions CI (typecheck, tests, build)
├── CONTRIBUTING.md                     # Contribution & leakage-safety rules
├── LICENSE                             # MIT License
├── package.json                        # Root monorepo orchestration scripts
├── README.md                           # Project documentation
├── Docs/                               # Engineering blueprint & architecture specs
│   ├── README.md                       # Blueprint index & locked v0.1 decisions
│   ├── 01_PRD.md                       # Product Requirements Document
│   ├── 02_TRD.md                       # Technical Requirements Document
│   ├── 03_SRS.md                       # Software Requirements Specification
│   ├── 04_DATABASE_SCHEMA.sql          # Reference PostgreSQL schema (cloud/future)
│   ├── 05_API_CONTRACTS.md             # REST/WebSocket contract specs
│   ├── 06_DATA_INGESTION.md            # Provider adapters & data quality rules
│   ├── 07_MODEL_TRAINING_PIPELINE.md   # Feature, label & training pipeline spec
│   ├── 08_QUANT_VALIDATION.md          # Walk-forward & anti-leakage validation gates
│   ├── 09_FIRST_14_DAYS.md             # Initial 14-day build roadmap
│   ├── 10_DECISION_LOG.md              # Architecture Decision Records (ADRs)
│   └── 11_EXTENSION_ARCHITECTURE.md    # Browser extension architecture notes
├── extension/                          # Manifest V3 Browser Extension
│   ├── build.mjs                       # esbuild bundler & static asset copier
│   ├── manifest.json                   # MV3 manifest (permissions, content scripts)
│   ├── package.json                    # Extension devDependencies & scripts
│   ├── tsconfig.json                   # Strict TypeScript config
│   ├── icons/                          # 16px, 48px, 128px PNG extension icons
│   ├── src/
│   │   ├── background/
│   │   │   └── service-worker.ts       # Message router, data fetch, inference, badge, recorder
│   │   ├── content/
│   │   │   ├── detector.ts             # Multi-platform URL/title/DOM chart extractor
│   │   │   ├── index.ts                # Content script entry, SPA observer, refresh loop
│   │   │   ├── overlay.css             # Floating HUD dark-mode styles
│   │   │   └── overlay.ts              # Draggable/collapsible HUD DOM renderer
│   │   ├── engine/
│   │   │   ├── consensus.ts            # 15 built-in + custom indicator voting engine
│   │   │   ├── dataSource.ts           # Binance/Yahoo/DomPriceBuffer waterfall & mappers
│   │   │   ├── features.ts             # Leakage-safe 10-feature extractor & scaler
│   │   │   ├── indicators.ts           # Pure math technical indicators (RSI, MACD, etc.)
│   │   │   ├── knn.ts                  # Client-side Euclidean kNN forecaster
│   │   │   ├── model.ts                # 3-way ensemble, regime classifier & abstention gate
│   │   │   ├── platforms.ts            # 29-platform registry & custom domain helpers
│   │   │   ├── presentation.ts         # Plain-English summaries, formatting & sparklines
│   │   │   ├── recorder.ts             # Throttled local signal reading recorder
│   │   │   ├── tradingProfile.ts       # Trading style presets & historical bar summary
│   │   │   └── weights.json            # Exported linear softmax weights (v0.1.0)
│   │   ├── options/                    # Extension Settings page (HTML/CSS/TS)
│   │   ├── popup/                      # Toolbar Popup UI (HTML/CSS/TS)
│   │   └── types/
│   │       └── market.ts               # Canonical TypeScript interfaces & defaults
│   └── tests/                          # 12 Node test suites (75 tests)
└── research/                           # Local Python Quantitative Research Package
    ├── pyproject.toml                  # Python >=3.11 project metadata
    ├── alphapulse_research/
    │   ├── __init__.py
    │   ├── baseline.py                 # Pure-Python 3-class softmax trainer & weights.json exporter
    │   ├── features.py                 # Python parity feature extractor (cutoff-safe)
    │   ├── knn.py                      # Python parity Euclidean kNN forecaster
    │   ├── types.py                    # Candle, FeatureRow, SplitWindow dataclasses
    │   └── validation.py               # Purged walk-forward splits & LeakageError checks
    └── tests/                          # 4 unittest modules (7 tests)
```

### End-to-End Data & Inference Flow

```text
Trading Page (TradingView, Binance, Binomo, Yahoo Finance, etc.)
  │
  ▼  [Content Script: detector.ts + index.ts]
  │  Reads URL, document.title, and DOM selectors (handles SPA switches)
  │  Extracts ChartContext { symbol, exchange, interval, lastPrice, platformId }
  │
  ▼  chrome.runtime.sendMessage({ type: "ANALYZE_CHART", payload: ChartContext })
  │
  ▼  [MV3 Service Worker: service-worker.ts]
  │  1. Resolves TradingProfile calibration & effective timeframe (chart_sync vs locked)
  │  2. Fetches OHLCV candles via Data Waterfall (plus Silver SI=F if silverCorr enabled):
  │       Binance Spot REST (api.binance.com -> data-api.binance.vision)
  │         └─► Yahoo Finance Chart/Search (query1 -> query2, 60m->4h resample)
  │               └─► DomPriceBuffer (time-bucketed live DOM prices)
  │  3. Filters strictly to finalized candles (isFinal === true, min 30 bars)
  │  4. Extracts 10 standardized features (features.ts)
  │  5. Runs 3-Way Inference (model.ts):
  │       • Linear Softmax (weights.json)
  │       • Euclidean kNN (knn.ts, k=8 over up to 180 historical bars)
  │       • Indicator Consensus (consensus.ts, 15 built-in + custom indicators)
  │  6. Applies Regime Classifier + Abstention Gate (threshold & minMargin)
  │  7. Updates extension toolbar badge (UP / DN / --), saves lastForecast,
  │     and appends throttled reading to signalRecordings
  │
  ▼  Returns ForecastResult to Content Script
  │
  ▼  [Floating HUD: overlay.ts + presentation.ts]
     Renders signal, confidence, P(UP)/P(DOWN)/P(FLAT) bar, regime,
     top feature drivers, consensus breakdown, and 24-bar sparkline.
```

### Core Subsystems Explained

#### 1. Multi-Platform Detector (`extension/src/content/detector.ts`, `engine/platforms.ts`)
- Recognizes 29 platforms by hostname (`detectPlatformFromUrl`) and falls back to generic chart detection when `hasTradingChartEvidence` finds chart canvases/price elements.
- Handles SPA navigation (e.g., switching tickers in TradingView without reloading) by preferring live DOM/title over stale URL query parameters.
- Normalizes intervals (`"1"`, `"60"`, `"D"`, `"1W"` → `"1m"`, `"1h"`, `"1d"`, `"1w"`) and parses formatted price strings with commas/currency symbols.

#### 2. Market Data Waterfall (`extension/src/engine/dataSource.ts`)
- **Crypto (`binance_public`):** Maps pairs like `BTCUSDT`, `ETH/USD`, `SOL-PERP` to Binance Spot symbols and requests 100 klines from `https://api.binance.com/api/v3/klines` with automatic failover to `https://data-api.binance.vision` on HTTP errors/451 blocks.
- **Equities, Forex, Indices & Futures (`yahoo_public`):** Maps TradingView continuous futures (`ES1!` → `ES=F`), forex pairs (`EURUSD` → `EURUSD=X`), OTC suffixes, exchange suffixes (`NSE` → `.NS`, `BSE` → `.BO`, `LSE` → `.L`, etc.), and common aliases (`SPX` → `^GSPC`, `NIFTY` → `^NSEI`, `XAUUSD` → `GC=F`, `XAGUSD` → `SI=F`). Falls back to Yahoo Finance `/v1/finance/search` when direct lookup returns 404, and resamples `60m` bars into `4h` bars when `4h` is requested.
- **DOM Fallback (`dom_fallback`):** Records live observed prices into `DomPriceBuffer` (persisted in `chrome.storage.local` under `domBufferState`), automatically finalizing expired time buckets.
- **Data Quality Classification:**
  - `healthy`: ≥ 30 finalized bars within expected freshness window.
  - `degraded`: Valid bars outside live intraday window (e.g., weekend/after-hours) or `dom_fallback` with ≥ 30 finalized bars.
  - `stale`: Feed age exceeds staleness threshold (forecast suppressed).
  - `insufficient`: Fewer than 30 finalized bars (forecast suppressed).

#### 3. Feature Engineering (`extension/src/engine/features.ts`)
Computes 10 deterministic features strictly from `isFinal === true` candles (`MIN_FINALIZED_CANDLES = 30`):
1. `logReturn1` — 1-bar log return (scaled × 100)
2. `logReturn3` — 3-bar log return (scaled × 100)
3. `logReturn6` — 6-bar log return (scaled × 100)
4. `emaFastSlowSpread` — `(EMA9 - EMA21) / EMA21` (scaled × 100)
5. `rsi14` — 14-bar Relative Strength Index (scaled `(rsi14 - 50) / 25`)
6. `macdHistogram` — `MACD(12, 26, 9)` histogram normalized by `close` (scaled × 100)
7. `atrNormalized` — `ATR(14) / close` (scaled × 100)
8. `bollingerZ` — `(close - SMA20) / StdDev20`
9. `realizedVol12` — 12-bar realized volatility of log returns (scaled × 100)
10. `volumeZ20` — 20-bar volume Z-score

#### 4. 3-Way Hybrid Inference & Abstention (`extension/src/engine/model.ts`, `knn.ts`, `consensus.ts`)
- **Probability Blending:**
  - When Linear + kNN + Consensus are all available:
    `P = 0.35 * Linear + 0.30 * kNN + 0.35 * Consensus`
  - When Linear + kNN (no consensus):
    `P = 0.55 * Linear + 0.45 * kNN`
  - When Linear + Consensus (insufficient history for kNN):
    `P = 0.55 * Linear + 0.45 * Consensus`
- **Euclidean kNN (`knn.ts`):** Searches up to 180 historical finalized bars (`DEFAULT_K = 8`, `DEFAULT_MIN_NEIGHBORS = 5`), computes Euclidean distance on standardized features, and weights each neighbor's future return by `1 / (distance + 1e-4)` against an ATR-scaled flat band (`max(0.0005, atrNormalized * 0.25)`).
- **Indicator Consensus (`consensus.ts`):**
  - **15 Default Enabled Built-in Indicators:** `rsi14`, `macd`, `ema9_21`, `sma10_20`, `bollinger`, `stochastic`, `adx14`, `cci20`, `williamsR14`, `mfi14`, `obv`, `vwap20`, `supertrend`, `ichimoku`, `silverCorr` (Silver `SI=F` same/inverse correlation).
  - **3 Optional Built-in Indicators (off by default):** `parabolicSar`, `roc12`, `cmf20`.
  - **8 Custom Indicator Types:** Users can add unlimited custom-period indicators (`ema_cross`, `sma_cross`, `rsi`, `cci`, `williams_r`, `roc`, `bollinger`, `stochastic`).
- **Market Regimes:** `steady_uptrend`, `high_vol_uptrend`, `steady_downtrend`, `high_vol_downtrend`, `high_vol_chop`, `low_vol_range` (or `unknown` when abstaining on bad data).
- **Abstention Gate:** Outputs `NEUTRAL` (`abstained: true`, `confidence: 0`) if `dataQuality` is `insufficient` or `stale`, or if consensus is `NEUTRAL` and either `max(pUp, pDown) < abstainThreshold` or `|pUp - pDown| < minMargin`.

#### 5. Trading Profiles (`extension/src/engine/tradingProfile.ts`)

| Style | Tag | Default TF | Recommended TFs | Abstain Threshold | Consensus Ratio | Min Margin | Horizon |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `scalping` | `SCALP` | `1m` | `1m`, `3m`, `5m` | `0.48` | `0.50` | `0.04` | Next 3–5 bars |
| `intraday` | `INTRADAY` | `15m` | `5m`, `15m`, `30m`, `1h` | `0.52` | `0.50` | `0.06` | Intraday session |
| `swing` | `SWING` | `4h` | `1h`, `4h`, `1d` | `0.55` | `0.55` | `0.07` | Multi-day swing |
| `position` | `POSITION` | `1d` | `4h`, `1d`, `1w` | `0.58` | `0.60` | `0.08` | Multi-week trend |
| `custom` | `CUSTOM` | `15m` | `1m`, `5m`, `15m`, `1h`, `4h`, `1d` | User-defined (`0.52`) | User-defined (`0.50`) | `0.06` | Custom horizon |

#### 6. Python Research & Leakage Prevention (`research/alphapulse_research/`)
- **`features.py` & `knn.py`:** Pure-Python equivalents of the TypeScript feature extractor and Euclidean kNN forecaster, enforcing strict `cutoff_time` filtering so future candles cannot leak into historical queries.
- **`validation.py`:** `build_walk_forward_splits` generates chronological folds with a configurable `purge_gap` (default `5` bars), and `assert_no_leakage` raises `LeakageError` if any training label overlaps the test window start.
- **`baseline.py`:** `train_softmax_baseline` trains a 3-class L2-regularized softmax model in pure Python and `export_weights_json` writes an extension-compatible `weights.json`.

### Engineering Blueprint (`Docs/`)

The `Docs/` directory contains the full v0.1 system design and specification:

| File | Description |
| --- | --- |
| `Docs/01_PRD.md` | Product vision, target users, scope, and outcomes |
| `Docs/02_TRD.md` | Technical architecture, stack, deployment, and reliability |
| `Docs/03_SRS.md` | Functional and non-functional requirements |
| `Docs/04_DATABASE_SCHEMA.sql` | PostgreSQL schema for optional cloud ingestion/storage |
| `Docs/05_API_CONTRACTS.md` | REST & WebSocket contract specifications |
| `Docs/06_DATA_INGESTION.md` | Provider adapters, normalization, and recovery |
| `Docs/07_MODEL_TRAINING_PIPELINE.md` | Features, labels, experiments, and inference |
| `Docs/08_QUANT_VALIDATION.md` | Leakage prevention, walk-forward testing, release gates |
| `Docs/09_FIRST_14_DAYS.md` | Initial two-week execution plan |
| `Docs/10_DECISION_LOG.md` | Assumptions, trade-offs, and ADRs |
| `Docs/11_EXTENSION_ARCHITECTURE.md` | Browser extension architecture details |

---

## Configuration & Environment Variables

### Local Research Environment (`.env`)

Copy `.env.example` to `.env` if configuring local research scripts:

```bash
cp .env.example .env
```

| Variable | Description | Default |
| --- | --- | --- |
| `ALPHAPULSE_DATA_DIR` | Directory for local research market datasets | `./data` |
| `ALPHAPULSE_DEFAULT_SYMBOL` | Default symbol for local research runs | `BTCUSDT` |
| `ALPHAPULSE_DEFAULT_TIMEFRAME` | Default candle interval for local research runs | `5m` |

> **Note:** No API keys or secrets are required for either the browser extension or the research suite.

### Extension Settings (`chrome.storage.local`)

Configured via the **Options** page or **Popup** UI and stored under `settings`:

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `overlayEnabled` | `boolean` | `true` | Show/hide the floating HUD overlay on trading pages |
| `tradingStyle` | `TradingStyle` | `"intraday"` | Active calibration preset (`scalping`, `intraday`, `swing`, `position`, `custom`) |
| `timeframeMode` | `"chart_sync" \| "locked"` | `"chart_sync"` | Follow active chart timeframe or lock to `preferredTimeframe` |
| `preferredTimeframe` | `string` | `"15m"` | Target interval when `timeframeMode === "locked"` |
| `tradingProfileConfirmed` | `boolean` | `false` | Enables toolbar badge updates and automatic signal recording |
| `abstainThreshold` | `number` | `0.52` | Minimum directional probability (`0.45`–`0.80`) used in `custom` style |
| `consensusMajorityRatio` | `number` | `0.5` | Majority ratio (`0.50`–`0.85`) required for indicator consensus signal |
| `refreshIntervalSec` | `number` | `15` | Auto-refresh cadence in seconds (`10`–`120`) |
| `preferPublicFeed` | `boolean` | `true` | Fetch Binance/Yahoo public OHLCV before falling back to DOM prices |
| `showTechnicalDetails` | `boolean` | `false` | Expand technical breakdown (probabilities, indicators, sparkline) in HUD |
| `enabledIndicators` | `string[]` | 15 default IDs | List of enabled built-in indicator IDs |
| `customIndicators` | `CustomIndicatorConfig[]` | `[]` | User-defined custom indicator configurations |
| `enabledPlatforms` | `string[]` | All 29 built-in IDs | Platforms where auto-detection and HUD injection are active |
| `customPlatformDomains` | `string[]` | `[]` | Additional user-approved domains registered via `chrome.scripting` |
| `overlayPosition` | `{ x, y } \| null` | `null` | Saved HUD screen coordinates |

---

## Available Scripts

### Root Scripts (`package.json`)

| Command | Description |
| --- | --- |
| `npm run build:ext` | Bundle TypeScript entrypoints and copy static assets into `extension/dist/` |
| `npm run typecheck:ext` | Run `tsc --noEmit` across `extension/src` and `extension/tests` |
| `npm run test:ext` | Run all 12 extension test suites (`node --test tests/*.test.ts`) |
| `npm run test:research` | Run Python `unittest` discovery in `research/tests` |
| `npm test` | Run both `test:ext` and `test:research` sequentially |

### Extension Scripts (`extension/package.json`)

| Command | Description |
| --- | --- |
| `npm --prefix extension run build` | Execute `node build.mjs` |
| `npm --prefix extension run typecheck` | Execute `tsc --noEmit` |
| `npm --prefix extension test` | Execute `node --test tests/*.test.ts` |

---

## Testing & CI

### Running Tests Locally

```bash
# 1. Type-check extension TypeScript
npm run typecheck:ext

# 2. Run all 75 extension tests + 7 Python research tests
npm test
```

You can also run individual test suites directly:

```bash
# Run a single extension test file
node --test extension/tests/model.test.ts

# Run a single Python research test file
python -m unittest research/tests/test_validation.py -v
```

### Test Coverage

- **Extension (`extension/tests/`, 12 suites / 75 tests):**
  - `indicators.test.ts` — Math accuracy for RSI, MACD, ATR, Bollinger, SuperTrend, Ichimoku, VWAP, OBV, MFI, ADX, CCI, Williams %R, Silver correlation.
  - `features.test.ts` — Minimum candle enforcement (`30`), intrabar lookahead rejection, finite feature extraction.
  - `knn.test.ts` — Euclidean kNN directional accuracy and intrabar candle exclusion.
  - `model.test.ts` — Softmax + kNN + consensus blending, abstention on stale/insufficient/low-edge data.
  - `consensus.test.ts` — 15 default indicators, custom indicators, Silver `SI1!`/`XAGUSDT` handling, dynamic reweighting.
  - `dataSource.test.ts` — Binance/Yahoo symbol & interval mapping, endpoint failover (`api.binance.com` → `data-api.binance.vision`, `query1` → `query2`), Yahoo search fallback, `60m` → `4h` resampling, `DomPriceBuffer` persistence.
  - `detector.test.ts` & `platforms.test.ts` — TradingView SPA switches, Binomo/Bybit/OKX/Yahoo/Finviz/Zerodha/generic detection, false-positive title filtering.
  - `tradingProfile.test.ts`, `recorder.test.ts`, `presentation.test.ts` — Style calibration, `chart_sync` vs `locked`, throttling, plain-English summaries, sparklines.
- **Research (`research/tests/`, 4 modules / 7 tests):**
  - `test_features.py`, `test_knn.py`, `test_baseline.py`, `test_validation.py` — Cutoff-time enforcement, deliberate leakage detection (`LeakageError`), purge-gap walk-forward splits, and `weights.json` export validation.

### Continuous Integration (`.github/workflows/ci.yml`)

Every push and pull request targeting `main` runs on `ubuntu-latest` with Node `24` and Python `3.12`:
1. `npm --prefix extension ci`
2. `npm run typecheck:ext`
3. `npm test`
4. `npm run build:ext`

---

## Deployment & Distribution

AlphaPulse is a client-side browser extension with no backend server required.

1. **Production Bundle:**
   ```bash
   npm --prefix extension ci
   npm run typecheck:ext
   npm test
   npm run build:ext
   ```
2. **Distribute or Sideload:**
   - **Local / Team Sideload:** Zip or share `extension/dist/` and load via **Load unpacked** in `chrome://extensions` with Developer mode enabled.
   - **Chrome Web Store / Edge Add-ons:** Package the contents of `extension/dist/` (ensuring `manifest.json` is at the archive root) and upload to the store developer dashboard.

---

## Troubleshooting

### Overlay Shows `Collecting live DOM prices (X/30 bars)`
- **Cause:** No free Binance or Yahoo Finance public feed matched the detected symbol, so AlphaPulse fell back to `DomPriceBuffer`.
- **Solution:** Keep the chart tab open while 30 time-bucketed bars accumulate, or verify the detected symbol in the HUD header. If using a custom ticker format, check if the symbol is listed on Yahoo Finance or Binance Spot.

### Overlay Shows `NEUTRAL` / `Market data is stale; forecast suppressed`
- **Cause:** The latest finalized candle is older than the staleness threshold (e.g., market closed over a weekend/holiday or feed timeout).
- **Solution:** AlphaPulse intentionally abstains rather than guessing on stale data. Wait for market open or click refresh on an active 24/7 symbol (e.g., `BTCUSDT`).

### Extension Not Appearing on a Custom Trading Site
- **Cause:** Custom domains require explicit origin permission via the Options page.
- **Solution:** Open AlphaPulse **Options** → **Platforms & Custom Domains**, add your domain (e.g., `app.example-broker.com`), and grant the browser host permission prompt when requested.

### `node --test` Fails on TypeScript Files
- **Cause:** Node.js version is older than `22.6` / `24` and lacks native TypeScript type-stripping support.
- **Solution:** Upgrade to Node.js `24+` (matching `.github/workflows/ci.yml`).

### `python -m unittest` Fails to Find `alphapulse_research`
- **Cause:** Command was not run from the repository root (`Alphapulse/`) or `PYTHONPATH` does not include `research/`.
- **Solution:** Run from the repository root (`npm run test:research`) or set `PYTHONPATH=research` before invoking `python -m unittest`.

---

## Contributing

Contributions are welcome! Please review [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. In short:
1. Keep core extension functionality **100% free of paid APIs**.
2. Never introduce **lookahead or data leakage** (only finalized candles for features; purged walk-forward splits for validation).
3. **Abstain rather than guess** on stale or insufficient data.
4. Use Conventional Commits (`feat(...)`, `fix(...)`, `docs(...)`, `test(...)`, `chore(...)`) and ensure `npm run typecheck:ext`, `npm test`, and `npm run build:ext` all pass.

---

## License & Disclaimer

Licensed under the [MIT License](LICENSE) © 2026 Parikshit Sharma.

**Disclaimer:** AlphaPulse is open-source quantitative research software. Forecasts are uncertain probability estimates, not guarantees or personalized financial advice. No live brokerage or order execution is included.
