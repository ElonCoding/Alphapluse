import math
from typing import Sequence

from .types import Candle, FeatureRow

MIN_FINALIZED_CANDLES = 30


def _ema_series(values: Sequence[float], period: int) -> list[float]:
    if not values or period <= 0:
        return []
    k = 2.0 / (period + 1.0)
    out = [values[0]]
    prev = values[0]
    for v in values[1:]:
        prev = v * k + prev * (1.0 - k)
        out.append(prev)
    return out


def _rsi(closes: Sequence[float], period: int = 14) -> float | None:
    if len(closes) < period + 1:
        return None
    gains = 0.0
    losses = 0.0
    for i in range(1, period + 1):
        diff = closes[i] - closes[i - 1]
        if diff >= 0:
            gains += diff
        else:
            losses -= diff
    avg_gain = gains / period
    avg_loss = losses / period
    for i in range(period + 1, len(closes)):
        diff = closes[i] - closes[i - 1]
        gain = diff if diff > 0 else 0.0
        loss = -diff if diff < 0 else 0.0
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
    if avg_loss == 0 and avg_gain == 0:
        return 50.0
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100.0 - (100.0 / (1.0 + rs))


def _safe_log_return(curr: float, prev: float) -> float:
    if curr <= 0 or prev <= 0:
        return 0.0
    return math.log(curr / prev)


def extract_feature_row(candles: Sequence[Candle], cutoff_time: int) -> FeatureRow | None:
    """Build a deterministic FeatureRow strictly using finalized candles <= cutoff_time."""
    eligible = sorted(
        (c for c in candles if c.is_final and c.close_time <= cutoff_time and c.close > 0),
        key=lambda c: c.open_time,
    )
    if len(eligible) < MIN_FINALIZED_CANDLES:
        return None

    closes = [c.close for c in eligible]
    volumes = [c.volume for c in eligible]
    n = len(closes)
    last_close = closes[-1]

    ema9 = _ema_series(closes, 9)[-1]
    ema21 = _ema_series(closes, 21)[-1]
    rsi_val = _rsi(closes, 14)
    if rsi_val is None:
        return None

    ema12 = _ema_series(closes, 12)
    ema26 = _ema_series(closes, 26)
    macd_line = [a - b for a, b in zip(ema12, ema26)]
    signal_line = _ema_series(macd_line, 9)
    macd_hist = (macd_line[-1] - signal_line[-1]) / last_close

    trs: list[float] = []
    for i in range(1, len(eligible)):
        curr, prev = eligible[i], eligible[i - 1]
        trs.append(max(curr.high - curr.low, abs(curr.high - prev.close), abs(curr.low - prev.close)))
    atr_14 = sum(trs[-14:]) / 14.0

    sma20 = sum(closes[-20:]) / 20.0
    sd20 = math.sqrt(sum((c - sma20) ** 2 for c in closes[-20:]) / 20.0)
    boll_z = (last_close - sma20) / sd20 if sd20 > 1e-12 else 0.0

    rets = [_safe_log_return(closes[i], closes[i - 1]) for i in range(n - 12, n)]
    mean_ret = sum(rets) / len(rets)
    rvol12 = math.sqrt(sum((r - mean_ret) ** 2 for r in rets) / len(rets))

    vol_mean = sum(volumes[-20:]) / 20.0
    vol_sd = math.sqrt(sum((v - vol_mean) ** 2 for v in volumes[-20:]) / 20.0)
    vol_z = (volumes[-1] - vol_mean) / vol_sd if vol_sd > 1e-12 else 0.0

    return FeatureRow(
        cutoff_time=cutoff_time,
        log_return_1=_safe_log_return(last_close, closes[-2]),
        log_return_3=_safe_log_return(last_close, closes[-4]),
        log_return_6=_safe_log_return(last_close, closes[-7]),
        ema_fast_slow_spread=(ema9 - ema21) / ema21 if ema21 > 0 else 0.0,
        rsi_14=rsi_val,
        macd_histogram=macd_hist,
        atr_normalized=atr_14 / last_close,
        bollinger_z=boll_z,
        realized_vol_12=rvol12,
        volume_z_20=vol_z,
    )
