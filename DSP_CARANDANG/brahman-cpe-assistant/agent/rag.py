"""Lightweight RAG engine for CpE manuals, handouts, and PDFs (hybrid Gemini + offline BM25/TF-IDF)."""

from __future__ import annotations

import io
import json
import math
import re
from collections import Counter
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

from google import genai
from pypdf import PdfReader

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
MANUALS_DIR = DATA_DIR / "manuals"
INDEX_PATH = DATA_DIR / "rag_index.json"

IMAGE_EXTENSIONS = {".bmp", ".jpeg", ".jpg", ".png", ".tif", ".tiff", ".webp"}
SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"} | IMAGE_EXTENSIONS
_TOKEN_RE = re.compile(r"[a-z0-9_+#]+")


def _ensure_dirs() -> None:
    MANUALS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


def _safe_filename(filename: str) -> str:
    base = Path(filename).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned or f"manual_{int(datetime.now().timestamp())}.txt"


@lru_cache(maxsize=1)
def _image_ocr_engine() -> Any:
    from rapidocr_onnxruntime import RapidOCR

    return RapidOCR()


def _load_index() -> dict[str, Any]:
    _ensure_dirs()
    if not INDEX_PATH.exists():
        return {"documents": {}, "chunks": []}
    try:
        return json.loads(INDEX_PATH.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {"documents": {}, "chunks": []}


def _save_index(index: dict[str, Any]) -> None:
    _ensure_dirs()
    INDEX_PATH.write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")


def extract_pages_from_bytes(filename: str, content: bytes) -> list[tuple[int | None, str]]:
    """Extract text grouped by page number (for PDFs) or single section (for text/markdown)."""
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(content))
        pages: list[tuple[int | None, str]] = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append((idx, text))
        return pages

    if ext in IMAGE_EXTENSIONS:
        import cv2
        import numpy as np

        image = cv2.imdecode(np.frombuffer(content, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError(f"Could not read image '{filename}'.")
        result, _ = _image_ocr_engine()(image)
        text = "\n".join(item[1] for item in (result or []) if len(item) > 1 and item[1]).strip()
        return [(1, text)] if text else []

    text = content.decode("utf-8", errors="ignore").strip()
    return [(None, text)] if text else []


def chunk_pages(
    filename: str,
    pages: list[tuple[int | None, str]],
    chunk_words: int = 200,
    overlap_words: int = 40,
) -> list[dict[str, Any]]:
    """Split extracted pages into overlapping word chunks preserving page metadata."""
    chunks: list[dict[str, Any]] = []
    step = max(1, chunk_words - overlap_words)

    for page_num, text in pages:
        words = text.split()
        if not words:
            continue
        for start in range(0, len(words), step):
            slice_words = words[start : start + chunk_words]
            chunk_text = " ".join(slice_words).strip()
            if not chunk_text:
                continue
            chunks.append(
                {
                    "id": f"{filename}::p{page_num or 0}::{len(chunks)}",
                    "source": filename,
                    "page": page_num,
                    "text": chunk_text,
                    "tokens": _tokenize(chunk_text),
                    "embedding": None,
                }
            )
            if start + chunk_words >= len(words):
                break
    return chunks


def _embed_texts_gemini(texts: list[str], api_key: str) -> list[list[float]] | None:
    """Optionally compute Gemini embeddings when an API key is available."""
    if not api_key or not texts:
        return None
    try:
        client = genai.Client(api_key=api_key)
        vectors: list[list[float]] = []
        # Batch in small groups to stay well within free-tier payload limits
        for i in range(0, len(texts), 16):
            batch = texts[i : i + 16]
            resp = client.models.embed_content(
                model="gemini-embedding-001",
                contents=batch,
            )
            embeddings = getattr(resp, "embeddings", None) or []
            for item in embeddings:
                vals = getattr(item, "values", None)
                if not vals:
                    return None
                vectors.append(list(vals))
        return vectors if len(vectors) == len(texts) else None
    except Exception:  # noqa: BLE001
        return None


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def ingest_document(
    filename: str,
    content: bytes,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Parse, chunk, index, and store a PDF, Markdown, or TXT manual."""
    safe_name = _safe_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        allowed = ".pdf, .md, .txt, .png, .jpg, .jpeg, .webp, .tif, .tiff, .bmp"
        raise ValueError(f"Unsupported file type '{ext}'. Allowed: {allowed}")

    pages = extract_pages_from_bytes(safe_name, content)
    if not pages:
        raise ValueError(f"No readable text found inside '{safe_name}'.")

    chunks = chunk_pages(safe_name, pages)
    vectors = _embed_texts_gemini([c["text"] for c in chunks], api_key or "")
    if vectors:
        for chunk, vec in zip(chunks, vectors):
            chunk["embedding"] = vec

    _ensure_dirs()
    (MANUALS_DIR / safe_name).write_bytes(content)

    index = _load_index()
    # Replace any existing chunks for the same filename
    index["chunks"] = [c for c in index.get("chunks", []) if c.get("source") != safe_name]
    index["chunks"].extend(chunks)

    doc_meta = {
        "filename": safe_name,
        "pages": len(pages) if ext in ({".pdf"} | IMAGE_EXTENSIONS) else 1,
        "chunks": len(chunks),
        "has_embeddings": bool(vectors),
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }
    index.setdefault("documents", {})[safe_name] = doc_meta
    _save_index(index)
    return doc_meta


def ensure_default_manuals_loaded(api_key: str | None = None) -> None:
    """Ensure any starter manuals placed in data/manuals/ are indexed."""
    _ensure_dirs()
    index = _load_index()
    known = set(index.get("documents", {}).keys())
    for path in sorted(MANUALS_DIR.iterdir()):
        if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS and path.name not in known:
            try:
                ingest_document(path.name, path.read_bytes(), api_key=api_key)
            except Exception:  # noqa: BLE001
                continue


def list_documents() -> list[dict[str, Any]]:
    """List all indexed manuals/PDFs."""
    ensure_default_manuals_loaded()
    index = _load_index()
    docs = list(index.get("documents", {}).values())
    docs.sort(key=lambda d: d.get("uploaded_at", ""), reverse=True)
    return docs


def delete_document(filename: str) -> bool:
    """Remove a manual and its indexed chunks."""
    safe_name = _safe_filename(filename)
    index = _load_index()
    existed = safe_name in index.get("documents", {})
    index.get("documents", {}).pop(safe_name, None)
    index["chunks"] = [c for c in index.get("chunks", []) if c.get("source") != safe_name]
    _save_index(index)

    file_path = MANUALS_DIR / safe_name
    if file_path.exists():
        file_path.unlink()
        existed = True
    return existed


def retrieve_context(
    query: str,
    top_k: int = 3,
    api_key: str | None = None,
) -> list[dict[str, Any]]:
    """Retrieve the most relevant manual chunks using hybrid BM25 + optional Gemini embeddings."""
    ensure_default_manuals_loaded(api_key=api_key)
    index = _load_index()
    chunks = index.get("chunks", [])
    if not chunks:
        return []

    query_tokens = _tokenize(query)
    if not query_tokens:
        return []

    # Compute IDF across all chunks for reliable offline BM25-style lexical matching
    n_docs = len(chunks)
    df: Counter[str] = Counter()
    for ch in chunks:
        df.update(set(ch.get("tokens") or []))

    avg_len = sum(len(ch.get("tokens") or []) for ch in chunks) / max(1, n_docs)
    k1 = 1.4
    b = 0.75

    query_vec: list[float] | None = None
    if api_key and any(ch.get("embedding") for ch in chunks):
        res = _embed_texts_gemini([query], api_key)
        query_vec = res[0] if res else None

    scored: list[tuple[float, dict[str, Any]]] = []
    for ch in chunks:
        tokens = ch.get("tokens") or []
        if not tokens:
            continue
        tf = Counter(tokens)
        doc_len = len(tokens)
        bm25 = 0.0
        for qt in query_tokens:
            if qt not in tf:
                continue
            idf = math.log(1 + (n_docs - df[qt] + 0.5) / (df[qt] + 0.5))
            freq = tf[qt]
            denom = freq + k1 * (1 - b + b * (doc_len / max(1.0, avg_len)))
            bm25 += idf * ((freq * (k1 + 1)) / max(1e-6, denom))

        sem_score = 0.0
        if query_vec and ch.get("embedding"):
            sem_score = max(0.0, _cosine_similarity(query_vec, ch["embedding"]))

        combined = bm25 + (sem_score * 3.0)
        if combined > 0.25:
            scored.append((combined, ch))

    scored.sort(key=lambda item: item[0], reverse=True)
    results: list[dict[str, Any]] = []
    for score, ch in scored[:top_k]:
        results.append(
            {
                "source": ch["source"],
                "page": ch.get("page"),
                "text": ch["text"],
                "score": round(score, 3),
            }
        )
    return results
