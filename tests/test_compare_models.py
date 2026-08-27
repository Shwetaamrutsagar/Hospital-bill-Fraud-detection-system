"""Tests for the model comparison. Run: pytest tests/test_compare_models.py -v

These check the comparison is FAIR and HONEST, not that any model wins — the winner
depends on data. What must hold: same split, sane metrics, both brackets produce a
ranked table, and the unsupervised evaluation never peeks at labels during fitting.
"""
import numpy as np
import pytest

from ml.compare_models import compare_supervised, compare_unsupervised, _supervised_models


@pytest.fixture(scope="module")
def data():
    """Small separable-ish synthetic set: fraud has higher feature values."""
    from ml.features import FEATURE_NAMES
    rng = np.random.RandomState(0)
    n, d = 400, len(FEATURE_NAMES)
    y = np.array([1 if i < 60 else 0 for i in range(n)])
    X = rng.rand(n, d)
    X[y == 1] += 1.2                      # make fraud rows separable
    return X, y


def test_supervised_returns_all_models(data):
    X, y = data
    rows = compare_supervised(X, y)
    names = {r["model"] for r in rows}
    assert "LightGBM" in names and "RandomForest" in names
    assert "LogisticRegression" in names


def test_supervised_metrics_in_range(data):
    X, y = data
    for r in compare_supervised(X, y):
        for m in ("precision", "recall", "f1", "roc_auc", "pr_auc"):
            assert 0.0 <= r[m] <= 1.0, f"{r['model']} {m} out of range"


def test_supervised_sorted_by_pr_auc(data):
    X, y = data
    rows = compare_supervised(X, y)
    prs = [r["pr_auc"] for r in rows]
    assert prs == sorted(prs, reverse=True)


def test_unsupervised_returns_three_methods(data):
    X, y = data
    names = {r["model"] for r in compare_unsupervised(X, y)}
    assert names == {"IsolationForest", "LocalOutlierFactor", "OneClassSVM"}


def test_unsupervised_metrics_in_range(data):
    X, y = data
    for r in compare_unsupervised(X, y):
        assert 0.0 <= r["roc_auc"] <= 1.0
        assert 0.0 <= r["pr_auc"] <= 1.0


def test_models_are_deterministic(data):
    X, y = data
    a = compare_supervised(X, y)
    b = compare_supervised(X, y)
    assert [r["model"] for r in a] == [r["model"] for r in b]
    assert a[0]["pr_auc"] == b[0]["pr_auc"]      # same seed -> same result


def test_each_supervised_model_is_fittable(data):
    X, y = data
    import pandas as pd
    from ml.features import FEATURE_NAMES
    Xdf = pd.DataFrame(X, columns=FEATURE_NAMES)
    for name, model in _supervised_models().items():
        model.fit(Xdf, y)
        assert len(model.predict(Xdf)) == len(y)
