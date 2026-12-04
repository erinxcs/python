"""Agent Orchestrator: Ethics Gate -> Station Routing -> Gemini / Ollama / LM Studio Streaming."""

from __future__ import annotations

import asyncio
import json
import os
import threading
from typing import Any, AsyncGenerator

import httpx
from dotenv import load_dotenv
from google import genai

from agent.config import (
    DEFAULT_PROVIDER,
    PROVIDER_DEFAULTS,
    build_system_instruction,
)
from agent.ethics import EthicsAssessment, evaluate_ethics, route_station
from agent.rag import retrieve_context

load_dotenv()


def resolve_api_key(api_key_override: str | None = None) -> str:
    """Resolve Gemini API key from session override or environment."""
    if api_key_override and api_key_override.strip():
        return api_key_override.strip()
    return (os.getenv("GEMINI_API_KEY") or "").strip()


def resolve_provider_config(
    provider: str | None = None,
    model: str | None = None,
    base_url: str | None = None,
) -> tuple[str, str, str]:
    """Normalize provider, model, and local base URL using environment defaults."""
    clean_provider = (provider or DEFAULT_PROVIDER).strip().lower()
    if clean_provider not in PROVIDER_DEFAULTS:
        clean_provider = "gemini"

    defaults = PROVIDER_DEFAULTS[clean_provider]
    clean_model = (model or defaults["model"]).strip() or defaults["model"]
    clean_url = (base_url or defaults["base_url"]).strip().rstrip("/")
    return clean_provider, clean_model, clean_url


async def check_local_server(base_url: str) -> bool:
    """Quick non-blocking check to see if Ollama or LM Studio local API is reachable."""
    if not base_url:
        return False
    try:
        async with httpx.AsyncClient(timeout=0.7) as client:
            resp = await client.get(f"{base_url}/models")
            return resp.status_code < 500
    except httpx.HTTPError:
        return False


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def _format_rag_context(rag_chunks: list[dict[str, Any]]) -> str:
    """Format retrieved manual/PDF excerpts for LLM grounding and citation."""
    if not rag_chunks:
        return ""
    blocks = ["Relevant CpE Manual / PDF Excerpts (cite as [Source, Page X] when used):"]
    for idx, ch in enumerate(rag_chunks, start=1):
        loc = f"{ch['source']}, Page {ch['page']}" if ch.get("page") else ch["source"]
        blocks.append(f"[{idx}] ({loc})\n{ch['text']}")
    return "\n\n".join(blocks)


def _format_input_with_history(
    prompt: str,
    history: list[dict[str, str]],
    rag_chunks: list[dict[str, Any]] | None = None,
) -> str:
    """Format recent turns and retrieved manual context for Gemini Interactions."""
    parts: list[str] = []
    rag_block = _format_rag_context(rag_chunks or [])
    if rag_block:
        parts.append(rag_block)

    recent = history[-6:] if history else []
    if recent:
        lines = ["Conversation history (for context):"]
        for item in recent:
            role = "Student" if item.get("role") == "user" else "Brahman CpE AI"
            content = (item.get("content") or "").strip()
            if content:
                lines.append(f"{role}: {content[:800]}")
        parts.append("\n".join(lines))

    parts.append(f"Current Student Question:\n{prompt}")
    return "\n\n".join(parts)


def _build_openai_messages(
    prompt: str,
    history: list[dict[str, str]],
    system_instruction: str,
    rag_chunks: list[dict[str, Any]] | None = None,
) -> list[dict[str, str]]:
    """Build standard OpenAI-compatible chat messages for Ollama / LM Studio."""
    messages: list[dict[str, str]] = [{"role": "system", "content": system_instruction}]
    rag_block = _format_rag_context(rag_chunks or [])
    if rag_block:
        messages.append({"role": "system", "content": rag_block})

    for item in (history[-6:] if history else []):
        role = item.get("role")
        content = (item.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content[:1200]})
    messages.append({"role": "user", "content": prompt})
    return messages


def _build_flagged_response(assessment: EthicsAssessment) -> str:
    """Construct a clear, educational CpE ethics explanation when a prompt is blocked."""
    return (
        f"### CpE Ethics Gate Notice — Request Blocked\n\n"
        f"**Category:** {assessment.category}  \n"
        f"**Applicable Standard:** {assessment.principle}\n\n"
        f"{assessment.explanation}\n\n"
        f"#### How a Brahman Engineer Approaches This Ethically\n"
        f"{assessment.safe_alternative}"
    )


def _build_demo_fallback_response(
    prompt: str, station: str, assessment: EthicsAssessment, reason: str
) -> str:
    """Provide a realistic CpE demo answer when cloud/local LLM is unavailable."""
    lower = prompt.lower()

    if "pointer" in lower or "segfault" in lower or "nullptr" in lower:
        body = (
            "### Why This Causes a Segmentation Fault\n\n"
            "Dereferencing `nullptr` (`*ptr = 42;`) tries to write to memory address `0x0`, "
            "which is protected by the OS virtual memory unit.\n\n"
            "#### Safe C++ Fix\n"
            "```cpp\n"
            "#include <iostream>\n\n"
            "int main() {\n"
            "    int value = 0;\n"
            "    int* ptr = &value;  // Point to valid allocated memory\n"
            "    if (ptr != nullptr) {\n"
            "        *ptr = 42;\n"
            "        std::cout << \"Value: \" << *ptr << \"\\n\";\n"
            "    }\n"
            "    return 0;\n"
            "}\n"
            "```\n\n"
            "- **Check before dereferencing:** Always guard raw pointers or prefer `std::unique_ptr` / references.\n"
            "- **Engineering & Ethics Note:** Memory-safety bugs can cause critical embedded/software failures or security vulnerabilities (IEEE Code I.1)."
        )
    elif "karnaugh" in lower or "k-map" in lower or "logic" in lower:
        body = (
            "### 4-Variable Karnaugh Map (K-Map) Simplification\n\n"
            "A **4-variable K-Map** uses a 4x4 Gray-code grid (`00, 01, 11, 10`) so adjacent cells differ by only **1 bit**, "
            "letting you eliminate redundant variables visually.\n\n"
            "1. **Arrange variables:** Put `AB` on rows and `CD` on columns in Gray code order (`00, 01, 11, 10`).\n"
            "2. **Plot minterms (`1`s):** Group adjacent `1`s in powers of 2 (`8, 4, 2, 1`), including wrap-around edges.\n"
            "3. **Extract minimal SOP:** Keep only variables that stay constant inside each group.\n\n"
            "#### Example\n"
            "If `F(A,B,C,D) = Σm(0, 1, 2, 3, 4, 5, 6, 7)`, all top two rows (`A = 0`) are `1`, so the circuit simplifies directly to **`F = A'`**—saving gates, propagation delay, and power.\n\n"
            "- **Engineering & Ethics Note:** Hardware minimization reduces power dissipation and component failure risk in digital systems."
        )
    elif "ra 10173" in lower or "privacy" in lower or "iot" in lower or "esp32" in lower:
        body = (
            "### System-Level ESP32 IoT Design + RA 10173 Data Privacy\n\n"
            "Combining **hardware–software co-design** with **ethical engineering**:\n\n"
            "- **Hardware Layer:** Isolate power rails, add flyback/ESD protection if driving locks/relays, and use regulated 3.3V logic for ESP32.\n"
            "- **Software & Security Layer:** Encrypt telemetry with **TLS (HTTPS / MQTTS)**, avoid hardcoding Wi-Fi/API secrets in firmware, and hash or tokenize student IDs.\n"
            "- **RA 10173 (Data Privacy Act) Compliance:** Collect only necessary fields (*data minimization*), display a clear privacy notice for consent, and enforce retention limits.\n\n"
            "```cpp\n"
            "// Example: Non-blocking sensor/RFID check skeleton (ESP32)\n"
            "unsigned long lastPollMs = 0;\n"
            "const unsigned long POLL_INTERVAL_MS = 250;\n\n"
            "void loop() {\n"
            "  if (millis() - lastPollMs >= POLL_INTERVAL_MS) {\n"
            "    lastPollMs = millis();\n"
            "    // Read sensor/UID, hash ID locally, send over HTTPS TLS\n"
            "  }\n"
            "}\n"
            "```"
        )
    elif station == "ethics_gate":
        body = (
            "### Computer Engineering Ethics & Brahman Leadership\n\n"
            "Guided by the **University of Batangas — Brahman Institute of Computer Engineering** Vision & Mission, "
            "a Brahman Engineer pairs technical skill with **ethical responsibility and leadership**:\n\n"
            "- **IEEE Code of Ethics I.1:** Hold paramount the safety, health, and welfare of the public.\n"
            "- **ACM Code 1.2 & 1.6:** Avoid harm and respect user privacy/confidentiality.\n"
            "- **Philippine Context:** Uphold **RA 10173** (Data Privacy Act) and **RA 10175** (Cybercrime Prevention Act) in all software, AI, and IoT deployments."
        )
    elif station == "hardware_bench":
        body = (
            "### CpE Hardware & System-Level Overview\n\n"
            "At the **Hardware & Tech Bench**, we connect digital/physical layers with system software:\n\n"
            "1. **Physical / Hardware Layer:** Voltage levels (3.3V/5V), timing constraints, buses (`UART`, `SPI`, `I2C`), and CPU/ALU execution.\n"
            "2. **System / Network Layer:** OS scheduling, memory management, or layered protocol encapsulation (Application → Transport TCP/UDP → Network IP → Link/Physical).\n"
            "3. **Reliability Check:** Always verify timing budgets, thermal/current limits, and fail-safe states."
        )
    else:
        body = (
            "### Brahman CpE Assistant — Technical Response\n\n"
            "Your prompt passed the **CpE Ethics Gate** and was routed to the **Code Terminal**.\n\n"
            "To unlock live AI responses:\n"
            "- **Cloud (Free):** Add a free `GEMINI_API_KEY` from Google AI Studio (`https://aistudio.google.com/apikey`), **or**\n"
            "- **Local Offline:** Switch to **Ollama** (`http://localhost:11434/v1`) or **LM Studio** (`http://localhost:1234/v1`) under **AI Engine (Gemini / Local)**."
        )

    return f"{body}\n\n> *Mode Note: {reason}*"


async def _stream_gemini_tokens(
    api_key: str,
    model: str,
    prompt_text: str,
    system_instruction: str,
) -> AsyncGenerator[str, None]:
    """Bridge the synchronous google-genai Interactions stream into an async generator."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()

    def _worker() -> None:
        try:
            client = genai.Client(api_key=api_key)
            stream = client.interactions.create(
                model=model,
                input=prompt_text,
                system_instruction=system_instruction,
                stream=True,
                store=False,
            )
            for event in stream:
                if getattr(event, "event_type", None) == "step.delta":
                    delta = getattr(event, "delta", None)
                    if delta is not None and getattr(delta, "type", None) == "text":
                        text = getattr(delta, "text", "")
                        if text:
                            loop.call_soon_threadsafe(queue.put_nowait, ("token", text))
            loop.call_soon_threadsafe(queue.put_nowait, ("done", None))
        except Exception as exc:  # noqa: BLE001
            loop.call_soon_threadsafe(queue.put_nowait, ("error", str(exc)))

    thread = threading.Thread(target=_worker, daemon=True)
    thread.start()

    while True:
        kind, payload = await queue.get()
        if kind == "token":
            yield payload
        elif kind == "done":
            break
        elif kind == "error":
            raise RuntimeError(payload)


async def _stream_openai_compatible_tokens(
    base_url: str,
    model: str,
    messages: list[dict[str, str]],
) -> AsyncGenerator[str, None]:
    """Stream tokens from Ollama or LM Studio's OpenAI-compatible /chat/completions endpoint."""
    url = f"{base_url.rstrip('/')}/chat/completions"
    payload = {
        "model": model,
        "messages": messages,
        "stream": True,
    }
    async with httpx.AsyncClient(timeout=120.0) as client:
        async with client.stream("POST", url, json=payload) as resp:
            resp.raise_for_status()
            async for raw_line in resp.aiter_lines():
                line = raw_line.strip()
                if not line or not line.startswith("data:"):
                    continue
                data_str = line[5:].strip()
                if data_str == "[DONE]":
                    break
                try:
                    chunk = json.loads(data_str)
                except json.JSONDecodeError:
                    continue
                choices = chunk.get("choices") or []
                if not choices:
                    continue
                delta = choices[0].get("delta") or {}
                token = delta.get("content")
                if token:
                    yield token


async def _emit_fallback(
    prompt: str,
    station: str,
    assessment: EthicsAssessment,
    reason: str,
    rag_chunks: list[dict[str, Any]] | None = None,
) -> AsyncGenerator[str, None]:
    fallback = _build_demo_fallback_response(
        prompt=prompt,
        station=station,
        assessment=assessment,
        reason=reason,
    )
    if rag_chunks:
        excerpts = "\n".join(
            f"- **[{ch['source']}"
            + (f", Page {ch['page']}" if ch.get("page") else "")
            + f"]:** {ch['text'][:240]}..."
            for ch in rag_chunks
        )
        fallback = f"### Retrieved From Your CpE Manuals\n\n{excerpts}\n\n---\n\n{fallback}"

    for idx in range(0, len(fallback), 28):
        yield _sse("token", {"text": fallback[idx : idx + 28]})
        await asyncio.sleep(0.012)


async def stream_agent_response(
    prompt: str,
    history: list[dict[str, str]],
    provider: str | None = None,
    model: str | None = None,
    base_url: str | None = None,
    api_key_override: str | None = None,
) -> AsyncGenerator[str, None]:
    """Run the 2D-synced CpE Agent pipeline and stream SSE events."""
    active_provider, active_model, active_url = resolve_provider_config(
        provider=provider, model=model, base_url=base_url
    )

    # Step 1: Move 2D Agent to Ethics Gate
    yield _sse(
        "agent_state",
        {
            "station": "ethics_gate",
            "phase": "checking",
            "action": "Scanning prompt at CpE Ethics Gate...",
        },
    )
    await asyncio.sleep(0.35)

    # Step 2: Evaluate Computer Engineering Ethics
    assessment = evaluate_ethics(prompt)
    yield _sse("ethics_result", assessment.to_dict())

    if assessment.status == "FLAGGED":
        yield _sse(
            "agent_state",
            {
                "station": "ethics_gate",
                "phase": "blocked",
                "action": f"Blocked: {assessment.category}",
            },
        )
        await asyncio.sleep(0.25)
        blocked_text = _build_flagged_response(assessment)
        for idx in range(0, len(blocked_text), 24):
            yield _sse("token", {"text": blocked_text[idx : idx + 24]})
            await asyncio.sleep(0.015)

        yield _sse(
            "done",
            {
                "station": "ethics_gate",
                "status": "blocked",
                "used_live_api": False,
                "provider": active_provider,
                "model": active_model,
            },
        )
        return

    # Step 2.5: Search uploaded CpE Manuals / PDFs (RAG)
    gemini_key = resolve_api_key(api_key_override) if active_provider == "gemini" else ""
    rag_chunks = await asyncio.to_thread(
        retrieve_context, prompt, 3, gemini_key or None
    )
    if rag_chunks:
        yield _sse(
            "agent_state",
            {
                "station": "manual_library",
                "phase": "working",
                "action": f"Retrieving from {len(rag_chunks)} manual excerpt(s)...",
            },
        )
        yield _sse(
            "rag_sources",
            {
                "sources": [
                    {
                        "source": ch["source"],
                        "page": ch.get("page"),
                        "excerpt": ch["text"][:160],
                    }
                    for ch in rag_chunks
                ]
            },
        )
        await asyncio.sleep(0.35)

    # Step 3: Route to Code Terminal, Hardware Bench, or Ethics Gate
    station, action = route_station(prompt, assessment)
    yield _sse(
        "agent_state",
        {
            "station": station,
            "phase": "working",
            "action": action,
        },
    )
    await asyncio.sleep(0.35)

    system_instruction = build_system_instruction(
        station=station,
        ethics_status=assessment.status,
        ethics_note=assessment.explanation,
    )
    used_live_api = False

    if active_provider == "gemini":
        if gemini_key:
            formatted_input = _format_input_with_history(prompt, history, rag_chunks)
            try:
                async for chunk in _stream_gemini_tokens(
                    api_key=gemini_key,
                    model=active_model,
                    prompt_text=formatted_input,
                    system_instruction=system_instruction,
                ):
                    used_live_api = True
                    yield _sse("token", {"text": chunk})
            except Exception as exc:  # noqa: BLE001
                async for ev in _emit_fallback(
                    prompt,
                    station,
                    assessment,
                    f"Gemini API call failed ({exc}); showing offline demo response.",
                    rag_chunks=rag_chunks,
                ):
                    yield ev
        else:
            async for ev in _emit_fallback(
                prompt,
                station,
                assessment,
                "Running in Demo Fallback Mode (no GEMINI_API_KEY configured yet).",
                rag_chunks=rag_chunks,
            ):
                yield ev
    else:
        messages = _build_openai_messages(prompt, history, system_instruction, rag_chunks)
        try:
            async for chunk in _stream_openai_compatible_tokens(
                base_url=active_url,
                model=active_model,
                messages=messages,
            ):
                used_live_api = True
                yield _sse("token", {"text": chunk})
        except Exception as exc:  # noqa: BLE001
            label = "Ollama" if active_provider == "ollama" else "LM Studio"
            async for ev in _emit_fallback(
                prompt,
                station,
                assessment,
                f"{label} server not reachable at {active_url} ({exc}); showing Demo Fallback response.",
                rag_chunks=rag_chunks,
            ):
                yield ev

    # Step 4: Return 2D agent to Intake Desk
    yield _sse(
        "done",
        {
            "station": "intake_desk",
            "status": "idle",
            "used_live_api": used_live_api,
            "provider": active_provider,
            "model": active_model,
        },
    )
