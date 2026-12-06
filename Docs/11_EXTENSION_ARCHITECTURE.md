# 11 — Zero-Cost TradingView Overlay Extension Architecture

## 1. Goal

Provide a completely free, open-source Manifest V3 browser extension that:
1. Automatically detects the active chart on TradingView (symbol, exchange/venue, timeframe, current price).
2. Computes technical/quantitative features and runs an interpretable ML directional model **directly in the browser** — no paid APIs, no API keys, no mandatory backend.
3. Renders a clean, collapsible, draggable floating HUD overlay directly over the TradingView chart showing:
   - Detected chart context (`SYMBOL · TIMEFRAME · VENUE`)
   - Directional bias (`UP`, `DOWN`, or `NEUTRAL / NO SIGNAL` when confidence is below threshold)
   - Calibrated probabilities (`P(UP)`, `P(DOWN)`, `P(FLAT)`) and volatility estimate
   - Top contributing feature signals (e.g., RSI, EMA trend, momentum, volume z-score)
   - Data source & freshness badge (`binance_public`, `dom_fallback`, or `stale`)

## 2. Data & Inference Flow (Zero-Cost)

```text
TradingView DOM (chart page)
  │  MutationObserver + URL/title/header parser
  ▼
ChartContext { symbol, exchange, interval, lastPrice }
  │
  ├─► Background Service Worker
  │     ├─ Try free public unauthenticated klines (Binance Spot REST for crypto)
  │     └─ Fallback to DOM-observed price buffer if symbol has no free public feed
  │
  ▼
Client-Side Feature Engine (extension/src/engine/features.ts)
  │  Finalized candles only (no intrabar lookahead)
  ▼
Client-Side ML Inference (extension/src/engine/model.ts + weights.json)
  │  Logistic / linear calibrated weights exported from research/
  │  Abstains (NO_SIGNAL) if confidence < threshold or data is stale/insufficient
  ▼
TradingView Overlay HUD + Extension Popup
```

## 3. Privacy & Security Guarantees

- **Zero API keys or secrets** stored or transmitted.
- **No browsing history collection**: content script activates only on `*.tradingview.com`.
- **No trading execution**: read-only research and directional context only.
- **Explicit uncertainty**: forecasts are probabilities, never financial advice or guarantees.
