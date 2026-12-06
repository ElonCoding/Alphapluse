from typing import Sequence

from .types import SplitWindow


class LeakageError(ValueError):
    """Raised when chronological ordering or purging invariants are violated."""


def build_walk_forward_splits(
    timestamps: Sequence[int],
    n_folds: int = 3,
    min_train_size: int = 60,
    test_size: int = 20,
    purge_gap: int = 5,
) -> list[SplitWindow]:
    """Create non-overlapping chronological walk-forward splits with purging."""
    if list(timestamps) != sorted(timestamps):
        raise LeakageError("Timestamps must be strictly sorted chronologically.")
    n = len(timestamps)
    splits: list[SplitWindow] = []
    for fold in range(n_folds):
        train_end_idx = min_train_size + fold * test_size - 1
        test_start_idx = train_end_idx + 1 + purge_gap
        test_end_idx = test_start_idx + test_size - 1
        if test_end_idx >= n:
            break
        splits.append(
            SplitWindow(
                fold=fold,
                train_start=timestamps[0],
                train_end=timestamps[train_end_idx],
                test_start=timestamps[test_start_idx],
                test_end=timestamps[test_end_idx],
            )
        )
    return splits


def assert_no_leakage(
    feature_timestamps: Sequence[int],
    label_end_timestamps: Sequence[int],
    split: SplitWindow,
) -> None:
    """Verify no training label overlaps test start and no feature exceeds cutoff."""
    if len(feature_timestamps) != len(label_end_timestamps):
        raise ValueError("feature_timestamps and label_end_timestamps must have equal length.")

    for ft, lt in zip(feature_timestamps, label_end_timestamps):
        if lt < ft:
            raise LeakageError(f"Label end time {lt} precedes feature cutoff {ft}.")
        if split.train_start <= ft <= split.train_end and lt >= split.test_start:
            raise LeakageError(
                f"Training sample (ft={ft}, lt={lt}) overlaps test window start {split.test_start}."
            )
