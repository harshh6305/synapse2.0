from datetime import datetime, timedelta, timezone
from typing import List, Optional
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LinearRegression


def forecast_storage(history: List[dict], total_capacity_bytes: int) -> dict:
    if len(history) < 3:
        return {
            "status": "INSUFFICIENT_DATA",
            "message": "At least 3 historical observations are required.",
            "historicalCount": len(history),
            "predictions": [],
        }

    parsed_points = []
    for item in history:
        dt = datetime.fromisoformat(item["timestamp"].replace("Z", "+00:00"))
        parsed_points.append((dt, float(item["usedBytes"])))
    parsed_points.sort(key=lambda x: x[0])

    t0 = parsed_points[0][0]
    X = np.array([[(dt - t0).total_seconds() / 86400.0] for dt, _ in parsed_points])
    y = np.array([val for _, val in parsed_points])

    model = LinearRegression()
    model.fit(X, y)

    last_day = float(X[-1][0])
    last_dt = parsed_points[-1][0]
    slope_bytes_per_day = float(model.coef_[0])
    r2_score = float(model.score(X, y)) if len(parsed_points) >= 2 else 0.0

    predictions = []
    for horizon in (7, 30, 90):
        pred_bytes = max(0.0, float(model.predict(np.array([[last_day + horizon]]))[0]))
        predictions.append(
            {
                "horizonDays": horizon,
                "date": (last_dt + timedelta(days=horizon)).isoformat(),
                "predictedBytes": int(round(pred_bytes)),
            }
        )

    exhaustion_date: Optional[str] = None
    recommended_add_gb = 0
    current_used = float(y[-1])
    if slope_bytes_per_day > 0 and total_capacity_bytes > current_used:
        days_remaining = (total_capacity_bytes - float(model.predict(np.array([[last_day]]))[0])) / slope_bytes_per_day
        if 0 < days_remaining <= 3650:
            exhaustion_date = (last_dt + timedelta(days=days_remaining)).astimezone(timezone.utc).isoformat()
            if days_remaining < 90:
                deficit = max(0.0, predictions[-1]["predictedBytes"] - total_capacity_bytes)
                recommended_add_gb = max(100, int(np.ceil(deficit / (1024**3))))

    return {
        "status": "OK",
        "model": "LinearRegression",
        "r2Score": round(r2_score, 4),
        "dailyGrowthBytes": int(round(slope_bytes_per_day)),
        "predictions": predictions,
        "exhaustionDate": exhaustion_date,
        "recommendedAdditionalGb": recommended_add_gb,
    }


def detect_activity_anomalies(feature_rows: List[List[float]]) -> dict:
    """
    Uses Scikit-learn IsolationForest when sufficient behavioral feature vectors (>= 10) exist,
    otherwise falls back to explainable threshold rules.
    Features per window: [deletes_count, renames_count, downloads_count, bytes_transferred_mb]
    """
    if len(feature_rows) < 10:
        flagged = []
        for idx, row in enumerate(feature_rows):
            deletes, renames, downloads, mb = row
            if deletes >= 15 or renames >= 25 or mb >= 5120:
                flagged.append({"index": idx, "reason": "Threshold rule exceeded", "features": row})
        return {"method": "RULE_THRESHOLD", "anomalies": flagged}

    X = np.array(feature_rows)
    clf = IsolationForest(contamination=0.1, random_state=42)
    preds = clf.fit_predict(X)
    anomalies = [
        {"index": i, "reason": "IsolationForest behavioral outlier", "features": feature_rows[i]}
        for i, p in enumerate(preds)
        if p == -1
    ]
    return {"method": "ISOLATION_FOREST", "anomalies": anomalies}
