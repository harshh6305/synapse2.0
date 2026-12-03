import base64
import io
from typing import List

try:
    from pypdf import PdfReader
except ImportError:  # pragma: no cover
    PdfReader = None

try:
    from docx import Document as DocxDocument
except ImportError:  # pragma: no cover
    DocxDocument = None

try:
    from PIL import Image
    import pytesseract
except ImportError:  # pragma: no cover
    Image = None
    pytesseract = None


def extract_text_from_bytes(content_bytes: bytes, file_name: str, mime_type: str) -> dict:
    ext = file_name.rsplit(".", 1)[-1].lower() if "." in file_name else ""

    if ext == "pdf" or mime_type == "application/pdf":
        if PdfReader is None:
            return {"text": "", "status": "FAILED", "error": "pypdf library not installed"}
        reader = PdfReader(io.BytesIO(content_bytes))
        pages = [page.extract_text() or "" for page in reader.pages]
        return {"text": "\n".join(pages).strip(), "status": "COMPLETED", "pages": len(pages)}

    if ext == "docx":
        if DocxDocument is None:
            return {"text": "", "status": "FAILED", "error": "python-docx not installed"}
        doc = DocxDocument(io.BytesIO(content_bytes))
        text = "\n".join(p.text for p in doc.paragraphs)
        return {"text": text.strip(), "status": "COMPLETED"}

    if mime_type.startswith("image/") or ext in {"png", "jpg", "jpeg", "webp", "bmp", "tiff"}:
        if Image is None or pytesseract is None:
            return {"text": "", "status": "FAILED", "error": "Pillow or pytesseract not installed"}
        try:
            img = Image.open(io.BytesIO(content_bytes))
            text = pytesseract.image_to_string(img)
            return {"text": text.strip(), "status": "COMPLETED"}
        except Exception as exc:
            return {"text": "", "status": "FAILED", "error": f"Tesseract OCR unavailable: {exc}"}

    return {
        "text": content_bytes.decode("utf-8", errors="ignore").strip(),
        "status": "COMPLETED",
    }


def extract_base64_and_chunk(
    content_base64: str,
    file_name: str,
    mime_type: str,
    chunk_size: int = 800,
    overlap: int = 120,
) -> dict:
    raw = base64.b64decode(content_base64)
    extracted = extract_text_from_bytes(raw, file_name, mime_type)
    text = extracted.get("text", "")
    segments: List[str] = []
    if text:
        step = max(1, chunk_size - overlap)
        for i in range(0, len(text), step):
            seg = text[i : i + chunk_size].strip()
            if seg:
                segments.append(seg)
    return {**extracted, "segments": segments}
