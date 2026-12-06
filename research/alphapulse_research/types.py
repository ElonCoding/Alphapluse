from dataclasses import dataclass


@dataclass(frozen=True)
class Candle:
    open_time: int
    close_time: int
    open: float
    high: float
    low: float
    close: float
    volume: float
    is_final: bool = True


@dataclass(frozen=True)
class FeatureRow:
    cutoff_time: int
    log_return_1: float
    log_return_3: float
    log_return_6: float
    ema_fast_slow_spread: float
    rsi_14: float
    macd_histogram: float
    atr_normalized: float
    bollinger_z: float
    realized_vol_12: float
    volume_z_20: float


@dataclass(frozen=True)
class SplitWindow:
    fold: int
    train_start: int
    train_end: int
    test_start: int
    test_end: int
