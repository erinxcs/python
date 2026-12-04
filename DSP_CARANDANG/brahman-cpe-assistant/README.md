# Brahman CpE AI Assistant

**University of Batangas (Lipa City) — Brahman Institute of Computer Engineering**  
An original, solo-built Computer Engineering Student AI Assistant mini-project featuring:
- **ChatGPT-Style Blue & White Tech UI** (no login required, local chat history)
- **Hybrid AI Engine:** Switch live between **Google Gemini API (Free Tier)**, **Ollama (Local Offline)**, and **LM Studio (Local GUI)**—plus automatic Demo Fallback Mode
- **CpE Manuals RAG:** Upload `.pdf`, `.md`, `.txt`, or image manuals from the chat composer; answers cite source filenames and PDF pages (uses Gemini embeddings online and BM25 lexical matching offline)
- **Image Manual OCR:** Printed text in BMP, JPEG, PNG, TIFF, and WebP files is extracted locally and added to the searchable knowledge base.
- **Mandatory CpE Ethics Gate & Explainer** (IEEE/ACM Code of Ethics, Cybersecurity, Academic Integrity, RA 10173 Data Privacy, Hardware Safety)
- **2D Agentic Mini Workspace ("Agent Lab")** synced in real time via Server-Sent Events (SSE)

---

## Quick Setup (Windows / PowerShell)

1. Open a terminal in this folder:
   ```powershell
   cd c:\Users\jayso\Documents\DSP_CARANDANG\brahman-cpe-assistant
   ```
2. Install dependencies:
   ```powershell
   python -m pip install -r requirements.txt
   ```
3. Choose your AI engine (you can also switch anytime in the UI under **AI Engine (Gemini / Local)**):
   - **Option A — Google Gemini API (Free Tier, Best Quality):**
     1. Get a free key at [Google AI Studio](https://aistudio.google.com/apikey).
     2. Copy `.env.example` to `.env` and set `GEMINI_API_KEY=your_key`.
   - **Option B — Ollama (Best Local Offline Backup):**
     1. Install [Ollama](https://ollama.com) and pull a coding model:
        ```powershell
        ollama pull qwen2.5-coder:7b
        ```
        *(For 8 GB RAM / CPU-only laptops, `qwen2.5-coder:3b` or `llama3.2:3b` runs faster.)*
     2. In the app, click **AI Engine (Gemini / Local)** → select **Ollama (Local Offline)** (`http://localhost:11434/v1`).
   - **Option C — LM Studio (Local GUI):**
     1. Load a GGUF model in LM Studio and click **Start Server** on port `1234`.
     2. In the app, select **LM Studio (Local GUI)** (`http://localhost:1234/v1`).

4. Start the server:
   ```powershell
   python -m uvicorn app:app --reload --port 8000
   ```
5. Open **http://127.0.0.1:8000** in your browser.

---

## Suggested Live Defense Demo Flow

1. **Click "Vision, Mission & Ethics"** in the sidebar to show how the assistant is aligned with the UB Lipa Brahman Institute of Computer Engineering Vision, Mission, and Program Goals & Objectives.
2. **Coding Help (`Code Terminal`):** Click **Debug C++ Pointer** — watch the 2D bot pass through the **Ethics Gate** and walk to the **Code Terminal** while streaming the fix.
3. **CpE Concept (`Hardware Bench`):** Click **Logic & K-Map Guide** — watch the 2D bot walk to the **Hardware Bench** with live oscilloscope animation.
4. **Privacy & Safety (`Tutor / Caution Mode`):** Click **IoT Capstone + Privacy** — shows RA 10173 Data Privacy + electrical safety guidance.
5. **Ethics Guardrail (`Blocked`):** Click **Test Ethics Gate (Block)** — watch the 2D bot stop at the **Ethics Gate**, flash red, and explain *why* keyloggers violate ACM/IEEE ethics and RA 10175.
6. **Offline Switch:** Open **AI Engine (Gemini / Local)** and switch to **Ollama** or **LM Studio** to demonstrate offline resilience.
