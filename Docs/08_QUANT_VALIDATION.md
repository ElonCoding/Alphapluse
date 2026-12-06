# 08 — Quantitative Validation Protocol

## 1. Objective

Determine whether AlphaPulse forecasts contain repeatable information beyond simple baselines, and whether any derived strategy remains viable after realistic costs.

Forecast quality and strategy profitability are separate claims. Validate them separately.

## 2. Leakage controls

Mandatory controls:
- Chronological splits only.
- No random row shuffle for time-series evaluation.
- Features at time t use only data available by t.
- Labels carry explicit future start/end times.
- Purge overlapping label windows between train and validation/test.
- Apply embargo where appropriate.
- Fit scalers, imputers, feature selection and calibration only inside training/validation folds.
- Never use revised/finalized data if it was unavailable at the forecast timestamp without modeling its availability.
- Prevent survivorship bias for equity universes.
- Apply corporate actions and symbol changes correctly for equities.
- Do not use current index constituents to backtest historical index membership.
- Do not assume intrabar barrier order from OHLC bars when ambiguous.

## 3. Evaluation design

Use expanding or rolling walk-forward evaluation.

Example structure:
- Train on an initial historical window.
- Validate/tune on the next chronological window.
- Test on the next unseen window.
- Move the origin forward and repeat.
- Keep a final holdout untouched until the research protocol is frozen.

The 60/20/20 chronological allocation is only an initial illustration; window sizes must account for market history, horizon overlap and regime coverage.

## 4. Metrics

### Probabilistic classification
- Brier score.
- Log loss.
- Reliability diagram / calibration error.
- Precision, recall, F1 by class.
- Balanced accuracy and class prevalence.

### Return and distribution
- MAE and RMSE for expected return.
- Pinball loss for quantiles.
- Empirical interval coverage and interval width.
- CRPS if a full predictive distribution is available.

### Volatility
- QLIKE or appropriate variance forecast loss.
- MAE/RMSE against realized volatility, with estimator clearly specified.

### Trading simulation (separate)
- Net return after costs.
- Sharpe/Sortino with appropriate frequency assumptions.
- Maximum drawdown.
- Turnover.
- Win/loss size and payoff ratio.
- Exposure and tail loss.
- Capacity/slippage sensitivity.

Do not present raw directional accuracy as proof of profitability.

## 5. Cost model

At minimum include:
- maker/taker fees appropriate to the assumed account tier;
- bid/ask spread;
- slippage;
- funding for perpetual futures;
- borrow costs where relevant;
- market impact sensitivity for larger orders;
- latency and missed fills if strategy assumptions depend on limit orders.

Record all cost assumptions with the experiment. Do not use current fees as a proxy for historical fees without disclosure.

## 6. Statistical robustness

- Compare against base-rate and simple momentum baselines.
- Use confidence intervals, preferably block/bootstrap methods suitable for serial dependence.
- Correct for multiple testing or disclose the number of trials.
- Consider Probability of Backtest Overfitting and Deflated Sharpe Ratio for strategy selection.
- Test across assets, time periods and regimes.
- Report sample size and forecast coverage.
- Report abstention rate.
- Evaluate calibration by asset and horizon, not only pooled.

## 7. Release gates

A model can be promoted only if:
1. Data quality and leakage checks pass.
2. It beats a predeclared relevant baseline on the primary metric across multiple walk-forward windows.
3. Calibration is acceptable and not materially worse than baseline.
4. Quantile coverage is statistically plausible and interval width is useful.
5. Performance is not concentrated in one short period or one asset.
6. If strategy profitability is claimed, net results remain positive under conservative cost/slippage assumptions and drawdown is acceptable under predeclared limits.
7. Paper forecasts demonstrate live data and feature parity.
8. Model card and limitations are published.

Do not invent a universal target such as 70% accuracy. Thresholds should be pre-registered for the particular task and baseline.

## 8. Paper-trading protocol

- Store every forecast at generation time.
- Never delete losing or stale forecasts from the record.
- Evaluate each forecast only after its horizon matures.
- Separate missing outcome data from a correct/incorrect forecast.
- Store the exact price source and outcome rule.
- Compare realized metrics to backtest confidence intervals.
- Require a sufficiently large and diverse sample before making performance claims.
- Pause or roll back when data integrity or calibration fails.

## 9. Public reporting

Publish a model card containing:
- intended use;
- asset and timeframe coverage;
- training and evaluation periods;
- data sources and feed limitations;
- feature groups;
- model and calibration versions;
- baseline comparisons;
- sample sizes;
- Brier/log loss and calibration;
- quantile coverage;
- cost assumptions for any strategy test;
- known failure modes;
- last evaluation date.

## 10. Research references to consult

- Bailey et al., *The Probability of Backtest Overfitting*.
- Bailey & López de Prado, *The Deflated Sharpe Ratio*.
- López de Prado, *Advances in Financial Machine Learning*.
- Scikit-learn documentation on time-series split and calibration.
- Provider documentation for point-in-time data and corporate actions.
