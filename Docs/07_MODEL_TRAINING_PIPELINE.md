# 07 — Model Training and Forecasting Pipeline

## 1. Modeling objective

Forecast distributions and calibrated probabilities for a specified instrument, venue, input timeframe and horizon.

Do not optimize for a single exact future price. Model tasks separately:
1. Direction: up/down/flat.
2. Return: conditional expected return or distribution.
3. Volatility: realized volatility over horizon.
4. Quantiles: q10/q50/q90 return estimates.
5. Barrier outcome: upper/lower/neither/ambiguous first-passage event, where intrabar ordering is observable.

## 2. Initial research universe

- Venue: Binance Spot.
- Symbols: BTCUSDT, ETHUSDT, SOLUSDT.
- Input timeframes: 5m, 15m, 1h, 4h.
- Horizons: initially one aligned horizon per timeframe, then expand after validation.
- Use finalized candles for v0.1 baseline.
- Intrabar prediction is a separate model/data problem.

## 3. Dataset contract

Each row must include:
- instrument and venue identifiers;
- candle open/close time;
- point-in-time feature values;
- label start and end timestamps;
- dataset version;
- feature-set version;
- quality flags;
- split assignment.

Exclude invalid or unresolved-gap windows. Preserve a record of exclusions.

## 4. Feature groups

### Returns and momentum
- log returns at multiple lags;
- cumulative returns;
- rolling momentum;
- price distance from rolling mean.

### Volatility
- rolling standard deviation of returns;
- ATR / normalized ATR;
- high-low range;
- EWMA volatility;
- realized volatility at multiple windows.

### Volume and activity
- volume z-score;
- quote-volume changes;
- trade-count changes where available;
- volume/return interaction.

### Trend and structure
- moving-average distances;
- RSI;
- MACD components;
- rolling highs/lows;
- trend-strength measures.

### Microstructure (later)
- bid/ask spread;
- order-book imbalance;
- trade imbalance;
- depth slope;
- quote update rate.

Only use microstructure features if historical data has the same fields and comparable sampling quality. Never train on features unavailable in production.

## 5. Labels

For horizon h:
`future_log_return = log(close[t+h] / reference_price[t])`

Direction labels:
- up if return exceeds a volatility-aware positive threshold;
- down if return is below a volatility-aware negative threshold;
- flat otherwise.

Threshold must be chosen using training data only, or defined ex ante. It may include estimated transaction-cost floor, but do not leak future volatility into the threshold.

For quantile regression, target future return directly.
For volatility, target future realized variance/volatility over the horizon.
For barrier models, define upper/lower barriers at prediction time using only known information. If both barriers are crossed inside one candle and order is unknown, label ambiguous or obtain finer data.

## 6. Baselines

Required baselines:
- no-change / zero-return;
- historical class-frequency predictor;
- simple momentum rule;
- logistic regression or regularized linear model;
- EWMA/GARCH volatility baseline.

A complex model is not useful unless it improves a relevant baseline out of sample.

## 7. Parallel model experiments

All candidates must use the same:
- dataset snapshot;
- feature cutoff;
- label definition;
- chronological split manifest;
- cost assumptions;
- evaluation code.

Initial candidates:
- Logistic regression (direction baseline).
- LightGBM classifier (direction).
- LightGBM regressor (expected return).
- LightGBM quantile regressors (q10/q50/q90).
- GARCH/EWMA (volatility).
- Regime classifier as a separate contextual model.

LSTM/TCN/Transformer experiments are deferred until tabular models and data volume justify them.

## 8. Training protocol

1. Freeze dataset snapshot and hash.
2. Freeze feature code version and configuration.
3. Generate chronological split manifest.
4. Fit preprocessing only on each training fold.
5. Train candidate model.
6. Tune hyperparameters only within training/validation windows.
7. Generate out-of-fold predictions.
8. Calibrate probabilities on a separate calibration window or via nested chronological procedure.
9. Evaluate once on final untouched holdout.
10. Log metrics, artifacts, code commit and environment.
11. Register candidate; do not auto-promote.

## 9. Calibration

Evaluate reliability by probability bucket and Brier score/log loss.
Possible calibrators:
- Platt/logistic calibration;
- isotonic regression when calibration sample is sufficiently large.

Fit calibrator only on validation/calibration data, never the final test period. Monitor calibration drift in live paper forecasts.

## 10. Ensemble

Do not use arbitrary equal weights.
- Use out-of-fold performance.
- Consider regime-specific weighting only with sufficient sample size.
- Keep ensemble selection inside validation folds.
- Compare ensemble to best single model and baselines.
- Include uncertainty and disagreement measures.
- If models disagree materially or data is out of distribution, abstain.

## 11. Inference output

Minimum:
- forecast ID;
- instrument/venue;
- created_at;
- input cutoff;
- source event time;
- input timeframe;
- forecast horizon;
- model and feature versions;
- status;
- class probabilities;
- expected return;
- quantile returns;
- volatility estimate;
- regime label if validated;
- data freshness/quality;
- explanation metadata.

No unsupported natural-language claim such as “strong buy” should be generated from a raw probability alone.

## 12. Drift monitoring

Monitor:
- feature distribution drift;
- prediction distribution drift;
- calibration drift;
- realized error by horizon;
- regime mix;
- missing feature rate;
- feed freshness;
- live-vs-training feature skew.

Drift triggers review, not automatic retraining/promotion.
