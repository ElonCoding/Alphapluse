import json
import sys
import tempfile
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alphapulse_research.baseline import export_weights_json, train_softmax_baseline
from alphapulse_research.types import FeatureRow


def _row(ret: float, rsi: float) -> FeatureRow:
    return FeatureRow(
        cutoff_time=1000,
        log_return_1=ret,
        log_return_3=ret * 2,
        log_return_6=ret * 3,
        ema_fast_slow_spread=ret,
        rsi_14=rsi,
        macd_histogram=ret * 0.5,
        atr_normalized=0.01,
        bollinger_z=1.0 if ret > 0 else -1.0,
        realized_vol_12=0.008,
        volume_z_20=0.5,
    )


class TestBaseline(unittest.TestCase):
    def test_trains_and_exports_extension_weights(self) -> None:
        rows = [_row(0.01, 70.0) for _ in range(10)] + [_row(-0.01, 30.0) for _ in range(10)]
        labels = [1] * 10 + [-1] * 10
        weights = train_softmax_baseline(rows, labels, epochs=40)

        self.assertEqual(weights["modelName"], "alphapulse_logreg_v1")
        w_up = weights["weightsUp"]
        w_down = weights["weightsDown"]
        assert isinstance(w_up, dict) and isinstance(w_down, dict)
        self.assertGreater(w_up["rsi14"], 0.0)
        self.assertLess(w_down["rsi14"], 0.0)

        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "weights.json"
            export_weights_json(weights, out)
            loaded = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(loaded["modelVersion"], "0.1.0")


if __name__ == "__main__":
    unittest.main()
