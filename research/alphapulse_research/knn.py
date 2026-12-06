from dataclasses import dataclass
import math
from typing import Sequence

from .baseline import scale_feature_row
from .types import FeatureRow


@dataclass(frozen=True)
class KnnPrediction:
    p_up: float
    p_down: float
    p_flat: float
    expected_return: float
    neighbor_count: int
    mean_distance: float


def _euclidean_distance(a: Sequence[float], b: Sequence[float]) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def predict_knn_euclidean(
    rows: Sequence[FeatureRow],
    future_returns: Sequence[float],
    query_idx: int,
    k: int = 8,
    horizon: int = 1,
    min_neighbors: int = 5,
    flat_threshold: float = 0.0005,
) -> KnnPrediction | None:
    """
    Leakage-safe k-Nearest Neighbors (Euclidean distance) directional forecaster.
    Only historical indices `t` with `t + horizon <= query_idx` are eligible so
    no future label information beyond `query_idx` can leak into the forecast.
    """
    if len(rows) != len(future_returns):
        raise ValueError("rows and future_returns must have equal length.")
    if query_idx < 0 or query_idx >= len(rows):
        raise IndexError("query_idx out of range.")
    if horizon < 1:
        raise ValueError("horizon must be >= 1.")

    max_hist_idx = query_idx - horizon
    if max_hist_idx + 1 < min_neighbors:
        return None

    query_scaled = scale_feature_row(rows[query_idx])
    flat_band = max(flat_threshold, rows[query_idx].atr_normalized * 0.25)

    neighbors: list[tuple[float, float]] = []
    for idx in range(0, max_hist_idx + 1):
        ret = future_returns[idx]
        if not math.isfinite(ret):
            continue
        dist = _euclidean_distance(query_scaled, scale_feature_row(rows[idx]))
        if math.isfinite(dist):
            neighbors.append((dist, ret))

    if len(neighbors) < min_neighbors:
        return None

    neighbors.sort(key=lambda item: item[0])
    top = neighbors[: max(1, min(k, len(neighbors)))]

    weight_sum = 0.0
    up_w = 0.0
    down_w = 0.0
    flat_w = 0.0
    weighted_ret = 0.0
    dist_sum = 0.0

    for dist, ret in top:
        w = 1.0 / (dist + 1e-4)
        weight_sum += w
        weighted_ret += w * ret
        dist_sum += dist
        if ret > flat_band:
            up_w += w
        elif ret < -flat_band:
            down_w += w
        else:
            flat_w += w

    if weight_sum <= 0.0:
        return None

    return KnnPrediction(
        p_up=up_w / weight_sum,
        p_down=down_w / weight_sum,
        p_flat=flat_w / weight_sum,
        expected_return=weighted_ret / weight_sum,
        neighbor_count=len(top),
        mean_distance=dist_sum / len(top),
    )
