import base64
from app.services.extraction_service import extract_base64_and_chunk
from app.services.forecasting_service import detect_activity_anomalies, forecast_storage
from app.services.gemini_service import rag_chat


def test_forecast_insufficient_data():
    res = forecast_storage([{"timestamp": "2026-11-01T00:00:00Z", "usedBytes": 1000}], 10000)
    assert res["status"] == "INSUFFICIENT_DATA"


def test_forecast_linear_regression_and_exhaustion():
    history = [
        {"timestamp": "2026-11-01T00:00:00Z", "usedBytes": 100 * 1024**3},
        {"timestamp": "2026-11-02T00:00:00Z", "usedBytes": 150 * 1024**3},
        {"timestamp": "2026-11-03T00:00:00Z", "usedBytes": 200 * 1024**3},
        {"timestamp": "2026-11-04T00:00:00Z", "usedBytes": 250 * 1024**3},
    ]
    res = forecast_storage(history, 1000 * 1024**3)
    assert res["status"] == "OK"
    assert res["model"] == "LinearRegression"
    assert len(res["predictions"]) == 3
    assert res["exhaustionDate"] is not None


def test_anomaly_detection():
    normal = [[1, 2, 5, 20.0] for _ in range(12)]
    normal.append([45, 80, 120, 9500.0])  # Ransomware-like spike
    res = detect_activity_anomalies(normal)
    assert res["method"] == "ISOLATION_FOREST"
    assert any(a["index"] == 12 for a in res["anomalies"])


def test_text_extraction_and_rag_insufficient():
    raw_b64 = base64.b64encode(b"Synapse distributed architecture test document.").decode("ascii")
    res = extract_base64_and_chunk(raw_b64, "notes.txt", "text/plain")
    assert res["status"] == "COMPLETED"
    assert len(res["segments"]) == 1

    rag_empty = rag_chat("What is the secret?", [])
    assert "Insufficient information" in rag_empty["answer"]
