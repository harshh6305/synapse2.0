from typing import List, Optional
from fastapi import FastAPI
from pydantic import BaseModel
from app.services.extraction_service import extract_base64_and_chunk
from app.services.forecasting_service import detect_activity_anomalies, forecast_storage
from app.services.gemini_service import classify_text, embed_texts, rag_chat, summarize_text

app = FastAPI(title="SYNAPSE AI & Predictive Analytics Service", version="1.0.0")


class DocumentPayload(BaseModel):
    fileName: str
    mimeType: str = "text/plain"
    contentBase64: str


class ClassifyPayload(BaseModel):
    text: str
    fileName: Optional[str] = None


class EmbedPayload(BaseModel):
    texts: List[str]


class ChatPayload(BaseModel):
    question: str
    segments: List[dict]


class ForecastPayload(BaseModel):
    history: List[dict]
    totalCapacityBytes: int


class AnomalyPayload(BaseModel):
    featureRows: List[List[float]]


@app.get("/health")
def health():
    return {"status": "up", "service": "synapse-ai-service"}


@app.post("/ocr")
def ocr(payload: DocumentPayload):
    return extract_base64_and_chunk(payload.contentBase64, payload.fileName, payload.mimeType)


@app.post("/summarize")
def summarize(payload: DocumentPayload):
    extracted = extract_base64_and_chunk(payload.contentBase64, payload.fileName, payload.mimeType)
    return summarize_text(extracted.get("text", ""), payload.fileName)


@app.post("/classify")
def classify(payload: ClassifyPayload):
    return classify_text(payload.text, payload.fileName)


@app.post("/embed")
def embed(payload: EmbedPayload):
    return embed_texts(payload.texts)


@app.post("/chat")
def chat(payload: ChatPayload):
    return rag_chat(payload.question, payload.segments)


@app.post("/forecast")
def forecast(payload: ForecastPayload):
    return forecast_storage(payload.history, payload.totalCapacityBytes)


@app.post("/anomaly")
def anomaly(payload: AnomalyPayload):
    return detect_activity_anomalies(payload.featureRows)
