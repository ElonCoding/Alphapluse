import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alphapulse_research.features import MIN_FINALIZED_CANDLES, extract_feature_row
from alphapulse_research.types import Candle


def _make_candles(n: int, step: float = 0.5) -> list[Candle]:
    out: list[Candle] = []
    for i in range(n):
        c = 100.0 + i * step
        out.append(
            Candle(
                open_time=i * 300_000,
                close_time=(i + 1) * 300_000 - 1,
                open=c - 0.2,
                high=c + 0.5,
                low=c - 0.5,
                close=c,
                volume=1000.0 + i,
                is_final=True,
            )
        )
    return out


class TestFeatures(unittest.TestCase):
    def test_requires_minimum_candles(self) -> None:
        candles = _make_candles(MIN_FINALIZED_CANDLES - 1)
        self.assertIsNone(extract_feature_row(candles, cutoff_time=10**12))

    def test_respects_cutoff_time_no_future_leakage(self) -> None:
        candles = _make_candles(40, step=0.4)
        cutoff = candles[32].close_time
        # Corrupt future candles after cutoff
        corrupted = list(candles)
        corrupted[35] = Candle(
            open_time=candles[35].open_time,
            close_time=candles[35].close_time,
            open=99999.0,
            high=99999.0,
            low=1.0,
            close=99999.0,
            volume=999999.0,
            is_final=True,
        )
        r1 = extract_feature_row(candles, cutoff_time=cutoff)
        r2 = extract_feature_row(corrupted, cutoff_time=cutoff)
        self.assertIsNotNone(r1)
        self.assertEqual(r1, r2)


if __name__ == "__main__":
    unittest.main()
