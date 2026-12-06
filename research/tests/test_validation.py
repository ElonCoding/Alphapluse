import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alphapulse_research.validation import (
    LeakageError,
    assert_no_leakage,
    build_walk_forward_splits,
)


class TestValidation(unittest.TestCase):
    def test_walk_forward_splits_purge_gap(self) -> None:
        ts = [i * 60_000 for i in range(120)]
        splits = build_walk_forward_splits(ts, n_folds=3, min_train_size=60, test_size=15, purge_gap=5)
        self.assertEqual(len(splits), 3)
        for s in splits:
            self.assertLess(s.train_end, s.test_start)

    def test_detects_deliberate_leakage(self) -> None:
        ts = [i * 60_000 for i in range(100)]
        split = build_walk_forward_splits(ts, n_folds=1, min_train_size=60, test_size=20, purge_gap=5)[0]
        # Deliberately set label_end of a training sample into the test window
        ft = [split.train_start, split.train_end]
        lt = [split.train_start + 60_000, split.test_start + 60_000]
        with self.assertRaises(LeakageError):
            assert_no_leakage(ft, lt, split)


if __name__ == "__main__":
    unittest.main()
