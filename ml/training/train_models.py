"""Train portable demo artifacts for the VelocityGuard model service.

Run from repository root: python3 ml/training/train_models.py
The generator creates normal and attack-shaped records solely for replayable
demonstration training; real production training must use governed labelled data.
"""
from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from xgboost import XGBClassifier

FEATURES = [
    "amount", "user_tx_count_1m", "ip_tx_count_1m", "device_tx_count_1m",
    "amount_deviation", "time_since_last_transaction_sec", "account_age_days",
    "new_device", "country_change", "cluster_score",
]

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "artifacts"
ARTIFACTS.mkdir(exist_ok=True)

rng = np.random.default_rng(42)
normal = np.column_stack([
    rng.lognormal(7.3, 0.55, 5000), rng.poisson(2, 5000), rng.poisson(3, 5000),
    rng.poisson(2, 5000), rng.beta(2, 8, 5000), rng.exponential(260, 5000),
    rng.integers(30, 1800, 5000), rng.binomial(1, 0.07, 5000),
    rng.binomial(1, 0.04, 5000), rng.poisson(2, 5000),
])
attack = np.column_stack([
    rng.lognormal(6.2, 1.0, 1000), rng.poisson(18, 1000), rng.poisson(36, 1000),
    rng.poisson(19, 1000), rng.beta(7, 2, 1000), rng.exponential(4, 1000),
    rng.integers(1, 45, 1000), rng.binomial(1, 0.75, 1000),
    rng.binomial(1, 0.5, 1000), rng.poisson(13, 1000),
])

isolation_forest = IsolationForest(n_estimators=180, contamination=0.035, random_state=42)
isolation_forest.fit(normal)

X = np.vstack([normal, attack])
y = np.concatenate([np.zeros(len(normal)), np.ones(len(attack))])
classifier = XGBClassifier(
    n_estimators=180, max_depth=4, learning_rate=0.06, subsample=0.9,
    colsample_bytree=0.9, eval_metric="logloss", random_state=42,
)
classifier.fit(X, y)

joblib.dump({"model": isolation_forest, "features": FEATURES}, ARTIFACTS / "isolation_forest.joblib")
joblib.dump({"model": classifier, "features": FEATURES}, ARTIFACTS / "xgboost_classifier.joblib")
print(f"Wrote artifacts to {ARTIFACTS}")
