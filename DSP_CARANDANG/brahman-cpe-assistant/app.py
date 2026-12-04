"""FastAPI application for the Brahman CpE AI Assistant mini-project."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agent.config import INSTITUTION_CHARTER, PROVIDER_DEFAULTS
from agent.orchestrator import (
    check_local_server,
    resolve_api_key,
    resolve_provider_config,
    stream_agent_response,
)
from agent.rag import delete_document, ingest_document, list_documents

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(
    title="Brahman CpE AI Assistant",
    description="University of Batangas (Lipa City) — Brahman Institute of Computer Engineering AI Assistant",
    version="1.1.0",
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=8000)


class ChatStreamRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=6000)
    history: list[ChatTurn] = Field(default_factory=list)
    provider: Literal["gemini", "ollama", "lmstudio"] | None = None
    model: str | None = Field(default=None, max_length=120)
    base_url: str | None = Field(default=None, max_length=300)


@app.get("/")
async def index() -> FileResponse:
    """Serve the ChatGPT-style UI + 2D Agent Lab."""
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
async def health(
    provider: Literal["gemini", "ollama", "lmstudio"] | None = Query(default=None),
    model: str | None = Query(default=None),
    base_url: str | None = Query(default=None),
    x_gemini_api_key: str | None = Header(default=None),
) -> dict:
    """Report server status, active provider readiness, and defaults."""
    active_provider, active_model, active_url = resolve_provider_config(
        provider=provider, model=model, base_url=base_url
    )
    if active_provider == "gemini":
        ready = bool(resolve_api_key(x_gemini_api_key))
    else:
        ready = await check_local_server(active_url)

    return {
        "status": "ok",
        "provider": active_provider,
        "model": active_model,
        "base_url": active_url,
        "ready": ready,
        "live_gemini": active_provider == "gemini" and ready,
        "providers": PROVIDER_DEFAULTS,
        "institution": f"{INSTITUTION_CHARTER['university']} — {INSTITUTION_CHARTER['department']}",
    }


@app.get("/api/charter")
async def charter() -> dict:
    """Return UB BiCpES Vision, Mission, Goals/Objectives, and Ethics Pillars."""
    return INSTITUTION_CHARTER


@app.get("/api/rag/docs")
async def rag_docs() -> dict:
    """List indexed CpE manuals and PDFs."""
    return {"documents": list_documents()}


@app.post("/api/rag/upload")
async def rag_upload(
    file: UploadFile = File(...),
    x_gemini_api_key: str | None = Header(default=None),
) -> dict:
    """Upload and index a PDF, Markdown, or TXT manual for RAG."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Manual file exceeds 15 MB limit.")

    api_key = resolve_api_key(x_gemini_api_key)
    try:
        meta = ingest_document(file.filename, content, api_key=api_key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "indexed", "document": meta}


@app.delete("/api/rag/docs/{filename}")
async def rag_delete(filename: str) -> dict:
    """Delete an indexed manual by filename."""
    removed = delete_document(filename)
    if not removed:
        raise HTTPException(status_code=404, detail="Manual not found.")
    return {"status": "deleted", "filename": filename}


@app.post("/api/chat/stream")
async def chat_stream(
    payload: ChatStreamRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> StreamingResponse:
    """Stream 2D Agent Lab states, Ethics Gate verdict, and assistant tokens via SSE."""
    cleaned_prompt = payload.prompt.strip()
    if not cleaned_prompt:
        raise HTTPException(status_code=400, detail="Prompt cannot be empty.")

    history_dicts = [turn.model_dump() for turn in payload.history]
    return StreamingResponse(
        stream_agent_response(
            prompt=cleaned_prompt,
            history=history_dicts,
            provider=payload.provider,
            model=payload.model,
            base_url=payload.base_url,
            api_key_override=x_gemini_api_key,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
