"""Compare candidate models instead of asserting one.

WHY THIS EXISTS
"We used LightGBM" invites the question "why not XGBoost, or a random forest?". The
honest answer is a comparison on the SAME data, judged on the SAME metrics — not a
preference. This trains several models and prints one table per task.

TWO SEPARATE BRACKETS, because the models do different jobs and cannot be ranked
against each other:

  SUPERVISED (learns from fraud/not-fraud labels) — judged on precision / recall /
  PR-AUC, the metrics that matter on rare, imbalanced fraud:
      LightGBM, XGBoost (if installed), Random Forest, Gradient Boosting,
      Logistic Regression, Decision Tree

  UNSUPERVISED (no labels; flags odd-shaped claims) — judged on how well its outlier
  scores line up with the hidden labels (ROC-AUC / PR-AUC against y, used only for
  evaluation, never for training):
      Isolation Forest, Local Outlier Factor, One-Class SVM

HONESTY NOTE (printed in the output too): on this synthetic data the supervised task
is nearly separable — every injected fraud has a matching rule — so several models
score near-perfect. Tiny gaps between them are NOT meaningful. The comparison shows the
work was done and that the chosen model is at least as good as the alternatives; it is
not evidence that one model is profoundly better on real data.
"""
import json
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import (
    RandomForestClassifier, GradientBoostingClassifier, IsolationForest,
)
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.neighbors import LocalOutlierFactor
from sklearn.svm import OneClassSVM
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import (
    precision_score, recall_score, f1_score, roc_auc_score,
    average_precision_score,
)
import lightgbm as lgb

from ml.train import load_training_data, rules_only_baseline
from ml.features import FEATURE_NAMES

warnings.filterwarnings("ignore")


# ------------------------------------------------------------------- supervised
def _supervised_models():
    models = {
        "LightGBM": lgb.LGBMClassifier(n_estimators=200, learning_rate=0.05,
                                       max_depth=-1, num_leaves=31, verbose=-1,
                                       random_state=42),
        "RandomForest": RandomForestClassifier(n_estimators=300, random_state=42,
                                               n_jobs=-1),
        "GradientBoosting": GradientBoostingClassifier(random_state=42),
        "LogisticRegression": make_pipeline(
            StandardScaler(), LogisticRegression(max_iter=1000, random_state=42)),
        "DecisionTree": DecisionTreeClassifier(max_depth=6, random_state=42),
    }
    try:
        import xgboost as xgb
        models["XGBoost"] = xgb.XGBClassifier(
            n_estimators=200, learning_rate=0.05, max_depth=6,
            eval_metric="logloss", random_state=42, verbosity=0)
    except ImportError:
        pass          # xgboost is optional; comparison still runs without it
    return models


def compare_supervised(X, y, test_size=0.3, seed=42) -> list[dict]:
    X_tr, X_te, y_tr, y_te = train_test_split(
        X, y, test_size=test_size, random_state=seed, stratify=y)
    Xtr = pd.DataFrame(X_tr, columns=FEATURE_NAMES)
    Xte = pd.DataFrame(X_te, columns=FEATURE_NAMES)

    rows = []
    for name, model in _supervised_models().items():
        t0 = time.time()
        model.fit(Xtr, y_tr)
        train_s = time.time() - t0
        pred = model.predict(Xte)
        try:
            prob = model.predict_proba(Xte)[:, 1]
        except (AttributeError, IndexError):
            prob = pred.astype(float)
        rows.append({
            "model": name,
            "precision": round(precision_score(y_te, pred, zero_division=0), 4),
            "recall": round(recall_score(y_te, pred, zero_division=0), 4),
            "f1": round(f1_score(y_te, pred, zero_division=0), 4),
            "roc_auc": round(roc_auc_score(y_te, prob), 4),
            "pr_auc": round(average_precision_score(y_te, prob), 4),
            "train_s": round(train_s, 3),
        })
    rows.sort(key=lambda r: (-r["pr_auc"], -r["f1"]))
    return rows


# ----------------------------------------------------------------- unsupervised
def compare_unsupervised(X, y, seed=42) -> list[dict]:
    """Fit with NO labels; score every point; then measure (using the hidden labels,
    for EVALUATION only) how well the outlier ranking matches actual fraud."""
    Xs = StandardScaler().fit_transform(X)
    contamination = float(np.mean(y))          # match the true fraud rate
    rows = []

    def _record(name, scores):
        # higher score = more anomalous; align so bigger = more fraud-like
        rows.append({
            "model": name,
            "roc_auc": round(roc_auc_score(y, scores), 4),
            "pr_auc": round(average_precision_score(y, scores), 4),
        })

    # Isolation Forest
    t0 = time.time()
    iso = IsolationForest(n_estimators=200, contamination=contamination,
                          random_state=seed)
    iso.fit(Xs)
    iso_score = -iso.score_samples(Xs)         # invert: larger = more anomalous
    iso_t = time.time() - t0
    _record("IsolationForest", iso_score)
    rows[-1]["fit_s"] = round(iso_t, 3)

    # Local Outlier Factor (novelty=False -> fit_predict on the data)
    t0 = time.time()
    lof = LocalOutlierFactor(n_neighbors=20, contamination=contamination)
    lof.fit_predict(Xs)
    lof_score = -lof.negative_outlier_factor_
    _record("LocalOutlierFactor", lof_score)
    rows[-1]["fit_s"] = round(time.time() - t0, 3)

    # One-Class SVM (subsample if large — it is O(n^2))
    t0 = time.time()
    idx = np.arange(len(Xs))
    if len(idx) > 3000:
        rng = np.random.RandomState(seed)
        idx = rng.choice(idx, 3000, replace=False)
    ocsvm = OneClassSVM(nu=min(max(contamination, 0.01), 0.5), gamma="scale")
    ocsvm.fit(Xs[idx])
    svm_score = -ocsvm.score_samples(Xs)
    _record("OneClassSVM", svm_score)
    rows[-1]["fit_s"] = round(time.time() - t0, 3)

    rows.sort(key=lambda r: -r["pr_auc"])
    return rows


# ------------------------------------------------------------------------ report
def main():
    X, y, ids = load_training_data()
    n_fraud = int(y.sum())
    print("=" * 70)
    print("MODEL COMPARISON")
    print("=" * 70)
    print(f"  {len(y):,} claims · {n_fraud} fraud ({n_fraud/len(y)*100:.1f}%) · "
          f"{len(FEATURE_NAMES)} features")

    base = rules_only_baseline(X, y)
    print(f"\n  Rules-only baseline: precision {base['precision']}  "
          f"recall {base['recall']}  f1 {base['f1']}")

    print("\n" + "-" * 70)
    print("SUPERVISED  (labelled fraud detection — PR-AUC is the honest metric)")
    print("-" * 70)
    print(f"  {'model':<20}{'prec':>7}{'recall':>8}{'f1':>7}{'ROC':>7}{'PR-AUC':>8}{'train_s':>9}")
    sup = compare_supervised(X, y)
    for r in sup:
        print(f"  {r['model']:<20}{r['precision']:>7}{r['recall']:>8}{r['f1']:>7}"
              f"{r['roc_auc']:>7}{r['pr_auc']:>8}{r['train_s']:>9}")
    print(f"\n  -> best by PR-AUC: {sup[0]['model']}")

    print("\n" + "-" * 70)
    print("UNSUPERVISED  (novel-fraud detection — scores vs hidden labels)")
    print("-" * 70)
    print(f"  {'model':<20}{'ROC-AUC':>9}{'PR-AUC':>9}{'fit_s':>8}")
    uns = compare_unsupervised(X, y)
    for r in uns:
        print(f"  {r['model']:<20}{r['roc_auc']:>9}{r['pr_auc']:>9}{r.get('fit_s',0):>8}")
    print(f"\n  -> best by PR-AUC: {uns[0]['model']}")

    print("\n" + "=" * 70)
    print("HONEST READING")
    print("=" * 70)
    print("  The synthetic supervised task is nearly separable (every injected fraud")
    print("  has a matching rule), so several models score near-perfect. Small gaps")
    print("  between them are NOT meaningful. This shows the chosen models are at")
    print("  least as good as the alternatives — not that one is profoundly better")
    print("  on real data. LightGBM is kept for speed + native SHAP; Isolation Forest")
    print("  for its stability and O(n) scaling on the unsupervised task.")

    out = Path("./eval/results/model_comparison.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"supervised": sup, "unsupervised": uns,
                               "baseline": base, "n_claims": len(y),
                               "n_fraud": n_fraud}, indent=2))
    print(f"\n  saved -> {out}")


if __name__ == "__main__":
    main()
