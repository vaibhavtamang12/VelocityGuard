"""Model-only service for VelocityGuard. It cannot make enforcement decisions."""
from pathlib import Path
import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

ARTIFACTS = Path(__file__).resolve().parent / "artifacts"
app = FastAPI(title="VelocityGuard ML Service", version="1.0.0")

class PredictionRequest(BaseModel):
    amount: float = Field(gt=0)
    user_tx_count_1m: float = Field(ge=0)
    ip_tx_count_1m: float = Field(ge=0)
    device_tx_count_1m: float = Field(ge=0)
    amount_deviation: float = Field(ge=0)
    time_since_last_transaction_sec: float = Field(ge=0)
    account_age_days: float = Field(ge=0)
    new_device: bool
    country_change: bool
    cluster_score: float = Field(ge=0)

def load_artifacts():
    try:
        anomaly = joblib.load(ARTIFACTS / "isolation_forest.joblib")
        classifier = joblib.load(ARTIFACTS / "xgboost_classifier.joblib")
        return anomaly, classifier
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail="Model artifacts unavailable; rule protection must remain active.") from error

@app.get("/health")
def health():
    anomaly, classifier = load_artifacts()
    return {"ok": True, "anomaly_features": anomaly["features"], "supervised_features": classifier["features"]}

@app.post("/predict")
def predict(request: PredictionRequest):
    anomaly, classifier = load_artifacts()
    row = np.array([[getattr(request, feature) for feature in anomaly["features"]]], dtype=float)
    # Isolation Forest: lower decision values are more anomalous. Normalise to 0-100.
    decision = float(anomaly["model"].decision_function(row)[0])
    anomaly_score = float(np.clip((0.16 - decision) / 0.32 * 100, 0, 100))
    probability = float(classifier["model"].predict_proba(row)[0, 1])
    return {"anomaly_score": round(anomaly_score, 4), "fraud_probability": round(probability, 6), "source": "isolation_forest+xgboost"}
