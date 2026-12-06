import json
import math
from pathlib import Path
from typing import Sequence

from .types import FeatureRow


def scale_feature_row(row: FeatureRow) -> list[float]:
    return [
        row.log_return_1 * 100.0,
        row.log_return_3 * 100.0,
        row.log_return_6 * 100.0,
        row.ema_fast_slow_spread * 100.0,
        (row.rsi_14 - 50.0) / 25.0,
        row.macd_histogram * 100.0,
        row.atr_normalized * 100.0,
        row.bollinger_z,
        row.realized_vol_12 * 100.0,
        row.volume_z_20,
    ]


FEATURE_KEYS_TS = [
    "logReturn1",
    "logReturn3",
    "logReturn6",
    "emaFastSlowSpread",
    "rsi14",
    "macdHistogram",
    "atrNormalized",
    "bollingerZ",
    "realizedVol12",
    "volumeZ20",
]


def _softmax3(z_up: float, z_down: float) -> tuple[float, float, float]:
    m = max(z_up, z_down, 0.0)
    eu = math.exp(z_up - m)
    ed = math.exp(z_down - m)
    ef = math.exp(-m)
    s = eu + ed + ef
    return eu / s, ed / s, ef / s


def train_softmax_baseline(
    rows: Sequence[FeatureRow],
    labels: Sequence[int],  # 1 = UP, -1 = DOWN, 0 = FLAT
    epochs: int = 80,
    lr: float = 0.05,
    l2: float = 1e-3,
) -> dict[str, object]:
    """Train a 3-class softmax linear model in pure Python and return extension-compatible weights."""
    if len(rows) != len(labels) or not rows:
        raise ValueError("rows and labels must be non-empty and equal length.")

    n_feat = len(FEATURE_KEYS_TS)
    w_up = [0.0] * n_feat
    w_down = [0.0] * n_feat
    b_up = 0.0
    b_down = 0.0

    scaled = [scale_feature_row(r) for r in rows]
    n = float(len(rows))

    for _ in range(epochs):
        g_w_up = [0.0] * n_feat
        g_w_down = [0.0] * n_feat
        g_b_up = 0.0
        g_b_down = 0.0

        for x, y in zip(scaled, labels):
            z_u = b_up + sum(w_up[j] * x[j] for j in range(n_feat))
            z_d = b_down + sum(w_down[j] * x[j] for j in range(n_feat))
            p_u, p_d, _ = _softmax3(z_u, z_d)

            t_u = 1.0 if y == 1 else 0.0
            t_d = 1.0 if y == -1 else 0.0
            du = p_u - t_u
            dd = p_d - t_d

            g_b_up += du
            g_b_down += dd
            for j in range(n_feat):
                g_w_up[j] += du * x[j]
                g_w_down[j] += dd * x[j]

        b_up -= lr * (g_b_up / n)
        b_down -= lr * (g_b_down / n)
        for j in range(n_feat):
            w_up[j] -= lr * (g_w_up[j] / n + l2 * w_up[j])
            w_down[j] -= lr * (g_w_down[j] / n + l2 * w_down[j])

    return {
        "modelName": "alphapulse_logreg_v1",
        "modelVersion": "0.1.0",
        "featureVersion": "1.0.0",
        "biasUp": round(b_up, 6),
        "biasDown": round(b_down, 6),
        "defaultAbstainThreshold": 0.52,
        "weightsUp": {k: round(w, 6) for k, w in zip(FEATURE_KEYS_TS, w_up)},
        "weightsDown": {k: round(w, 6) for k, w in zip(FEATURE_KEYS_TS, w_down)},
    }


def export_weights_json(weights: dict[str, object], output_path: Path) -> None:
    output_path.write_text(json.dumps(weights, indent=2) + "\n", encoding="utf-8")
