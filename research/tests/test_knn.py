import unittest

from alphapulse_research.knn import predict_knn_euclidean
from alphapulse_research.types import FeatureRow


def _make_row(cutoff_time: int, momentum: float) -> FeatureRow:
    return FeatureRow(
        cutoff_time=cutoff_time,
        log_return_1=momentum,
        log_return_3=momentum * 2.0,
        log_return_6=momentum * 3.0,
        ema_fast_slow_spread=momentum * 1.5,
        rsi_14=60.0 if momentum > 0 else 40.0,
        macd_histogram=momentum * 0.5,
        atr_normalized=0.004,
        bollinger_z=1.0 if momentum > 0 else -1.0,
        realized_vol_12=0.005,
        volume_z_20=0.5,
    )


class TestKnn(unittest.TestCase):
    def test_predicts_up_on_bullish_neighbors(self) -> None:
        rows = [_make_row(i * 300_000, 0.004 if i % 2 == 0 else -0.004) for i in range(20)]
        rets = [0.005 if i % 2 == 0 else -0.005 for i in range(20)]
        rows.append(_make_row(20 * 300_000, 0.004))
        rets.append(0.0)

        pred = predict_knn_euclidean(rows, rets, query_idx=20, k=5, horizon=1)
        self.assertIsNotNone(pred)
        assert pred is not None
        self.assertGreater(pred.p_up, pred.p_down)
        self.assertGreater(pred.expected_return, 0.0)

    def test_strictly_excludes_future_neighbors_beyond_query_cutoff(self) -> None:
        rows = [_make_row(i * 300_000, 0.003) for i in range(12)]
        # Historical bars before query_idx=8 are bearish; bars >= 8 are strongly bullish
        rets = [-0.01 if i < 8 else 0.05 for i in range(12)]

        pred = predict_knn_euclidean(rows, rets, query_idx=8, k=5, horizon=2)
        self.assertIsNotNone(pred)
        assert pred is not None
        # Must only use indices 0..6 (since 6+2 <= 8), all of which are -0.01
        self.assertGreater(pred.p_down, pred.p_up)
        self.assertLess(pred.expected_return, 0.0)


if __name__ == "__main__":
    unittest.main()
