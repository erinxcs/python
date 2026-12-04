/**
 * Brahman CpE AI Assistant — Frontend Controller
 * Handles ChatGPT-style threads (localStorage), SSE streaming, markdown/code blocks,
 * Vision/Mission/Ethics modal, and live synchronization with the 2D Agent Lab.
 */
(() => {
  const STORAGE_KEY_CHATS = "brahman_cpe_chats_v1";
  const STORAGE_KEY_API = "brahman_cpe_session_api_key";
  const STORAGE_KEY_PROVIDER = "brahman_cpe_provider_v1";

  const PROVIDER_PRESETS = {
    gemini: {
      label: "Gemini",
      model: "gemini-4-hydrogen",
      baseUrl: "",
      hint: "Uses Google Gemini API free tier (gemini-4-hydrogen). Strongest coding & CpE theory accuracy; requires internet + GEMINI_API_KEY.",
    },
    ollama: {
      label: "Ollama",
      model: "qwen2.5-coder:7b",
      baseUrl: "http://localhost:11434/v1",
      hint: "Runs 100% offline via Ollama. Run `ollama pull qwen2.5-coder:7b` (or `llama3.2:3b` for 8GB RAM laptops) before starting.",
    },
    lmstudio: {
      label: "LM Studio",
      model: "local-model",
      baseUrl: "http://localhost:1234/v1",
      hint: "Runs 100% offline via LM Studio Local Server. Load a model in LM Studio and click Start Server on port 1234.",
    },
  };

  const appShell = document.querySelector(".app-shell");
  const sidebar = document.getElementById("sidebar");
  const chatMessages = document.getElementById("chatMessages");
  const welcomeView = document.getElementById("welcomeView");
  const chatForm = document.getElementById("chatForm");
  const promptInput = document.getElementById("promptInput");
  const sendBtn = document.getElementById("sendBtn");
  const historyList = document.getElementById("historyList");
  const newChatBtn = document.getElementById("newChatBtn");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");
  const addManualBtn = document.getElementById("addManualBtn");
  const composerManualInput = document.getElementById("composerManualInput");
  const composerUploadStatus = document.getElementById("composerUploadStatus");
  const toggleLabBtn = document.getElementById("toggleLabBtn");
  const toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
  const modelLabel = document.getElementById("modelLabel");
  const modeBadge = document.getElementById("modeBadge");
  const labStatePill = document.getElementById("labStatePill");
  const pipelineLog = document.getElementById("pipelineLog");
  const ethicsCard = document.getElementById("ethicsSummaryCard");
  const ethicsCardBadge = document.getElementById("ethicsCardBadge");
  const ethicsCardBody = document.getElementById("ethicsCardBody");

  const charterModal = document.getElementById("charterModal");
  const charterBody = document.getElementById("charterBody");
  const manualsModal = document.getElementById("manualsModal");
  const manualCountBadge = document.getElementById("manualCountBadge");
  const manualUploadForm = document.getElementById("manualUploadForm");
  const manualFileInput = document.getElementById("manualFileInput");
  const manualUploadStatus = document.getElementById("manualUploadStatus");
  const manualsList = document.getElementById("manualsList");
  const settingsModal = document.getElementById("settingsModal");
  const providerSelect = document.getElementById("providerSelect");
  const providerHint = document.getElementById("providerHint");
  const providerModelInput = document.getElementById("providerModelInput");
  const providerBaseUrlInput = document.getElementById("providerBaseUrlInput");
  const localUrlGroup = document.getElementById("localUrlGroup");
  const geminiKeyGroup = document.getElementById("geminiKeyGroup");
  const apiKeyInput = document.getElementById("apiKeyInput");

  let chats = loadChats();
  let activeChatId = chats[0]?.id || null;
  let providerConfig = loadProviderConfig();
  let isStreaming = false;

  const lab2d = new window.AgentLab2D(
    document.getElementById("agentLabCanvas"),
    (station) => {
      promptInput.value = station.samplePrompt;
      autoResizeTextarea();
      promptInput.focus();
    }
  );

  // --- Initialization ---
  refreshHealth();
  refreshManualsList();
  renderHistory();
  renderActiveChat();

  // --- Event Listeners ---
  newChatBtn.addEventListener("click", () => {
    if (isStreaming) return;
    activeChatId = null;
    renderHistory();
    renderActiveChat();
    resetLabTelemetry();
    sidebar.classList.remove("open");
    promptInput.focus();
  });

  addManualBtn.addEventListener("click", () => composerManualInput.click());
  composerManualInput.addEventListener("change", async () => {
    const file = composerManualInput.files[0];
    composerManualInput.value = "";
    if (file) await uploadManual(file, composerUploadStatus);
  });

  toggleLabBtn.addEventListener("click", () => {
    appShell.classList.toggle("lab-hidden");
  });

  clearHistoryBtn.addEventListener("click", () => {
    if (isStreaming || chats.length === 0 || !window.confirm("Delete all chat history?")) return;
    chats = [];
    activeChatId = null;
    saveChats();
    renderHistory();
    renderActiveChat();
  });

  toggleSidebarBtn.addEventListener("click", () => {
    sidebar.classList.toggle("open");
  });

  document.querySelectorAll(".quick-chip, .welcome-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prompt = btn.getAttribute("data-prompt");
      if (!prompt || isStreaming) return;
      sidebar.classList.remove("open");
      sendPrompt(prompt);
    });
  });

  promptInput.addEventListener("input", autoResizeTextarea);
  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      chatForm.requestSubmit();
    }
  });

  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = promptInput.value.trim();
    if (!text || isStreaming) return;
    promptInput.value = "";
    autoResizeTextarea();
    sendPrompt(text);
  });

  // Modals
  document.getElementById("openManualsBtn").addEventListener("click", async () => {
    manualUploadStatus.textContent = "";
    manualsModal.classList.remove("hidden");
    await refreshManualsList();
  });

  manualUploadForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = manualFileInput.files[0];
    if (!file) {
      manualUploadStatus.textContent = "Please choose a .pdf, .md, or .txt manual first.";
      return;
    }
    await uploadManual(file, manualUploadStatus);
  });

  async function uploadManual(file, statusElement) {
    statusElement.textContent = `Indexing ${file.name}...`;
    const formData = new FormData();
    formData.append("file", file);
    const headers = {};
    const sessionKey = sessionStorage.getItem(STORAGE_KEY_API);
    if (sessionKey) headers["X-Gemini-Api-Key"] = sessionKey;

    try {
      const res = await fetch("/api/rag/upload", {
        method: "POST",
        headers,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      statusElement.textContent = `Indexed "${data.document.filename}" (${data.document.chunks} chunks).`;
      manualFileInput.value = "";
      await refreshManualsList();
    } catch (err) {
      statusElement.textContent = `Error: ${err.message}`;
    }
  }

  document.getElementById("openCharterBtn").addEventListener("click", async () => {
    charterModal.classList.remove("hidden");
    await loadCharterModal();
  });

  document.getElementById("openSettingsBtn").addEventListener("click", () => {
    providerSelect.value = providerConfig.provider || "gemini";
    syncSettingsModalFields(providerSelect.value, false);
    apiKeyInput.value = sessionStorage.getItem(STORAGE_KEY_API) || "";
    settingsModal.classList.remove("hidden");
  });

  providerSelect.addEventListener("change", () => {
    syncSettingsModalFields(providerSelect.value, true);
  });

  document.querySelectorAll(".close-modal").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-close");
      document.getElementById(id).classList.add("hidden");
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });

  document.getElementById("saveProviderBtn").addEventListener("click", () => {
    const selected = providerSelect.value;
    const preset = PROVIDER_PRESETS[selected] || PROVIDER_PRESETS.gemini;
    providerConfig = {
      provider: selected,
      model: providerModelInput.value.trim() || preset.model,
      baseUrl: selected === "gemini" ? "" : (providerBaseUrlInput.value.trim() || preset.baseUrl),
    };
    localStorage.setItem(STORAGE_KEY_PROVIDER, JSON.stringify(providerConfig));

    const keyVal = apiKeyInput.value.trim();
    if (keyVal) sessionStorage.setItem(STORAGE_KEY_API, keyVal);
    else sessionStorage.removeItem(STORAGE_KEY_API);

    settingsModal.classList.add("hidden");
    refreshHealth();
  });

  document.getElementById("resetProviderBtn").addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY_PROVIDER);
    sessionStorage.removeItem(STORAGE_KEY_API);
    providerConfig = { provider: "gemini", model: "gemini-4-hydrogen", baseUrl: "" };
    providerSelect.value = "gemini";
    syncSettingsModalFields("gemini", true);
    apiKeyInput.value = "";
    settingsModal.classList.add("hidden");
    refreshHealth();
  });

  // --- Core Chat & SSE Streaming ---
  async function sendPrompt(text) {
    if (!activeChatId) {
      const newChat = {
        id: `chat_${Date.now()}`,
        title: text.slice(0, 42) + (text.length > 42 ? "..." : ""),
        messages: [],
      };
      chats.unshift(newChat);
      activeChatId = newChat.id;
    }

    const chat = chats.find((c) => c.id === activeChatId);
    const historySnapshot = chat.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    chat.messages.push({ role: "user", content: text });
    saveChats();
    renderHistory();
    renderActiveChat();

    const assistantMsg = {
      role: "assistant",
      content: "",
      ethics: null,
    };
    chat.messages.push(assistantMsg);

    const { bubbleBody, pillSlot } = appendAssistantSkeleton();
    scrollToBottom();

    isStreaming = true;
    sendBtn.disabled = true;
    renderHistory();
    clearPipelineLog();
    setLabPill("working", "Working");

    try {
      const headers = { "Content-Type": "application/json" };
      const sessionKey = sessionStorage.getItem(STORAGE_KEY_API);
      if (sessionKey) headers["X-Gemini-Api-Key"] = sessionKey;

      const resp = await fetch("/api/chat/stream", {
        method: "POST",
        headers,
        body: JSON.stringify({
          prompt: text,
          history: historySnapshot,
          provider: providerConfig.provider,
          model: providerConfig.model,
          base_url: providerConfig.baseUrl || null,
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error(`HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          const parsed = parseSseFrame(frame);
          if (!parsed) continue;
          handleSseEvent(parsed.event, parsed.data, assistantMsg, bubbleBody, pillSlot);
        }
      }
    } catch (err) {
      assistantMsg.content = `Connection error while reaching the backend: \`${err.message}\``;
      bubbleBody.innerHTML = renderMarkdown(assistantMsg.content);
      setLabPill("blocked", "Error");
    } finally {
      isStreaming = false;
      sendBtn.disabled = false;
      saveChats();
      renderHistory();
      attachCopyHandlers(bubbleBody);
    }
  }

  function parseSseFrame(frame) {
    let eventName = "message";
    let dataLine = "";
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
    }
    if (!dataLine) return null;
    try {
      return { event: eventName, data: JSON.parse(dataLine) };
    } catch {
      return null;
    }
  }

  function handleSseEvent(event, data, assistantMsg, bubbleBody, pillSlot) {
    if (event === "agent_state") {
      lab2d.setState({
        station: data.station,
        phase: data.phase,
        action: data.action,
      });
      addPipelineStep(data.action);
      if (data.phase === "blocked") setLabPill("blocked", "Blocked");
      else setLabPill("working", "Working");
    } else if (event === "ethics_result") {
      assistantMsg.ethics = data;
      renderEthicsPill(pillSlot, data);
      updateEthicsCard(data);
      lab2d.setState({ ethicsStatus: data.status });
      addPipelineStep(`Ethics Gate: ${data.status} (${data.category})`);
    } else if (event === "rag_sources") {
      assistantMsg.sources = data.sources || [];
      renderSourcesPill(pillSlot, assistantMsg.sources);
      const names = [...new Set(assistantMsg.sources.map((s) => s.source))].join(", ");
      addPipelineStep(`Manuals RAG matched: ${names}`);
    } else if (event === "token") {
      assistantMsg.content += data.text || "";
      bubbleBody.innerHTML = renderMarkdown(assistantMsg.content);
      scrollToBottom();
    } else if (event === "done") {
      const wasBlocked = data.status === "blocked";
      lab2d.setState({
        station: data.station || "intake_desk",
        phase: wasBlocked ? "blocked" : "idle",
        action: wasBlocked ? "Ethics Alert" : "Ready!",
      });
      setLabPill(wasBlocked ? "blocked" : "idle", wasBlocked ? "Ethics Alert" : "Idle");
      addPipelineStep(
        wasBlocked
          ? "Completed with CpE Ethics block & educational guidance"
          : "Response delivered — returned to Intake Desk"
      );
      if (data.used_live_api) {
        const providerName = PROVIDER_PRESETS[data.provider]?.label || "AI";
        modeBadge.textContent =
          data.provider === "gemini" ? "Live Gemini API" : `${providerName} Local Live`;
      }
    }
  }

  // --- UI Rendering ---
  function renderActiveChat() {
    chatMessages.innerHTML = "";
    const chat = chats.find((c) => c.id === activeChatId);
    if (!chat || chat.messages.length === 0) {
      chatMessages.appendChild(welcomeView);
      welcomeView.style.display = "block";
      return;
    }

    for (const msg of chat.messages) {
      if (msg.role === "user") {
        appendUserMessage(msg.content);
      } else {
        const { bubbleBody, pillSlot } = appendAssistantSkeleton();
        if (msg.ethics) renderEthicsPill(pillSlot, msg.ethics);
        if (msg.sources?.length) renderSourcesPill(pillSlot, msg.sources);
        bubbleBody.innerHTML = renderMarkdown(msg.content);
        attachCopyHandlers(bubbleBody);
      }
    }
    scrollToBottom();
  }

  function appendUserMessage(content) {
    const row = document.createElement("div");
    row.className = "msg-row user";
    row.innerHTML = `
      <div class="msg-avatar">You</div>
      <div class="msg-bubble"><div class="msg-body">${renderMarkdown(content)}</div></div>
    `;
    chatMessages.appendChild(row);
  }

  function appendAssistantSkeleton() {
    if (welcomeView.parentElement === chatMessages) {
      chatMessages.removeChild(welcomeView);
    }
    const row = document.createElement("div");
    row.className = "msg-row assistant";
    row.innerHTML = `
      <div class="msg-avatar">AI</div>
      <div class="msg-bubble">
        <div class="pill-slot"></div>
        <div class="msg-body"><span style="color:#5c6f87">Thinking in the CpE Lab...</span></div>
      </div>
    `;
    chatMessages.appendChild(row);
    return {
      pillSlot: row.querySelector(".pill-slot"),
      bubbleBody: row.querySelector(".msg-body"),
    };
  }

  function renderEthicsPill(container, ethics) {
    const cls =
      ethics.status === "FLAGGED"
        ? "flagged"
        : ethics.status === "GUIDED"
        ? "guided"
        : "pass";
    const icon =
      ethics.status === "FLAGGED" ? "⛔" : ethics.status === "GUIDED" ? "⚠️" : "✅";
    const label =
      ethics.status === "FLAGGED"
        ? "Blocked by CpE Ethics"
        : ethics.status === "GUIDED"
        ? "Tutor / Safety Mode"
        : "Ethics Verified";

    const existing = container.querySelector(".ethics-pill");
    if (existing) existing.remove();
    const pill = document.createElement("div");
    pill.className = `ethics-pill ${cls}`;
    pill.title = ethics.principle;
    pill.innerHTML = `
      <span>${icon} ${label}</span>
      <span>•</span>
      <span>${escapeHtml(ethics.category)}</span>
    `;
    container.prepend(pill);
  }

  function renderSourcesPill(container, sources) {
    if (!sources || sources.length === 0) return;
    const existing = container.querySelector(".rag-pill");
    if (existing) existing.remove();

    const labels = [];
    const seen = new Set();
    for (const s of sources) {
      const tag = s.page ? `${s.source} (p.${s.page})` : s.source;
      if (!seen.has(tag)) {
        seen.add(tag);
        labels.push(tag);
      }
    }
    const pill = document.createElement("div");
    pill.className = "rag-pill";
    pill.textContent = `📚 Manuals: ${labels.join(", ")}`;
    container.appendChild(pill);
  }

  async function refreshManualsList() {
    try {
      const res = await fetch("/api/rag/docs");
      const data = await res.json();
      const docs = data.documents || [];
      manualCountBadge.textContent = String(docs.length);

      if (docs.length === 0) {
        manualsList.innerHTML = "<div class='manual-meta'>No manuals indexed yet. Upload a PDF or Markdown file above.</div>";
        return;
      }

      manualsList.innerHTML = "";
      for (const doc of docs) {
        const row = document.createElement("div");
        row.className = "manual-item";
        row.innerHTML = `
          <div>
            <div class="manual-name">📄 ${escapeHtml(doc.filename)}</div>
            <div class="manual-meta">${doc.pages} page(s) • ${doc.chunks} chunk(s)</div>
          </div>
          <button type="button" class="btn-outline-tech delete-manual-btn">Remove</button>
        `;
        row.querySelector(".delete-manual-btn").addEventListener("click", async () => {
          await fetch(`/api/rag/docs/${encodeURIComponent(doc.filename)}`, { method: "DELETE" });
          await refreshManualsList();
        });
        manualsList.appendChild(row);
      }
    } catch {
      manualsList.innerHTML = "<div class='manual-meta'>Could not load manuals list.</div>";
    }
  }

  function updateEthicsCard(ethics) {
    ethicsCard.className = "ethics-card " + ethics.status.toLowerCase();
    const icon =
      ethics.status === "FLAGGED" ? "⛔" : ethics.status === "GUIDED" ? "⚠️" : "✅";
    ethicsCardBadge.textContent = `${icon} ${ethics.category}`;
    ethicsCardBody.textContent = `${ethics.principle} — ${ethics.tip}`;
  }

  function renderHistory() {
    historyList.innerHTML = "";
    clearHistoryBtn.disabled = isStreaming || chats.length === 0;
    if (chats.length === 0) {
      const empty = document.createElement("div");
      empty.style.fontSize = "12px";
      empty.style.color = "#bfd9ff";
      empty.style.padding = "6px";
      empty.textContent = "No chats yet — ask a CpE question!";
      historyList.appendChild(empty);
      return;
    }
    for (const chat of chats) {
      const entry = document.createElement("div");
      entry.className = "history-entry";
      const btn = document.createElement("button");
      btn.className = `history-item ${chat.id === activeChatId ? "active" : ""}`;
      btn.innerHTML = `<span class="history-item-title">💬 ${escapeHtml(chat.title)}</span>`;
      btn.addEventListener("click", () => {
        if (isStreaming) return;
        activeChatId = chat.id;
        renderHistory();
        renderActiveChat();
        sidebar.classList.remove("open");
      });
      const deleteBtn = document.createElement("button");
      deleteBtn.className = "history-delete-btn";
      deleteBtn.type = "button";
      deleteBtn.title = `Delete "${chat.title}"`;
      deleteBtn.setAttribute("aria-label", `Delete "${chat.title}"`);
      deleteBtn.textContent = "×";
      deleteBtn.disabled = isStreaming;
      deleteBtn.addEventListener("click", () => {
        if (isStreaming || !window.confirm(`Delete "${chat.title}"?`)) return;
        chats = chats.filter((item) => item.id !== chat.id);
        if (activeChatId === chat.id) activeChatId = chats[0]?.id || null;
        saveChats();
        renderHistory();
        renderActiveChat();
      });
      entry.append(btn, deleteBtn);
      historyList.appendChild(entry);
    }
  }

  function setLabPill(cls, text) {
    labStatePill.className = `lab-state-pill ${cls}`;
    labStatePill.textContent = text;
  }

  function clearPipelineLog() {
    pipelineLog.innerHTML = "";
  }

  function addPipelineStep(text) {
    pipelineLog.querySelectorAll(".log-item").forEach((el) => el.classList.remove("active"));
    const li = document.createElement("li");
    li.className = "log-item active";
    li.innerHTML = `<span class="step-dot"></span><span>${escapeHtml(text)}</span>`;
    pipelineLog.appendChild(li);
    pipelineLog.scrollTop = pipelineLog.scrollHeight;
  }

  function resetLabTelemetry() {
    setLabPill("idle", "Idle");
    lab2d.setState({ station: "intake_desk", phase: "idle", action: "Ready!" });
    clearPipelineLog();
    addPipelineStep("Ready at Intake Desk — waiting for CpE prompt");
    ethicsCard.className = "ethics-card neutral";
    ethicsCardBadge.textContent = "🛡️ Ethics Gate Ready";
    ethicsCardBody.textContent =
      "Prompts are checked against IEEE/ACM Code of Ethics, Cybersecurity, Academic Integrity, and Data Privacy.";
  }

  async function refreshHealth() {
    try {
      const headers = {};
      const sessionKey = sessionStorage.getItem(STORAGE_KEY_API);
      if (sessionKey) headers["X-Gemini-Api-Key"] = sessionKey;

      const params = new URLSearchParams();
      if (providerConfig.provider) params.set("provider", providerConfig.provider);
      if (providerConfig.model) params.set("model", providerConfig.model);
      if (providerConfig.baseUrl) params.set("base_url", providerConfig.baseUrl);

      const res = await fetch(`/api/health?${params.toString()}`, { headers });
      const data = await res.json();
      const label = PROVIDER_PRESETS[data.provider]?.label || "Gemini";
      modelLabel.textContent = `${label} • ${data.model || "gemini-4-hydrogen"}`;

      if (data.provider === "gemini") {
        modeBadge.textContent = data.ready ? "Live Gemini API" : "Demo Mode (Add Key)";
      } else {
        modeBadge.textContent = data.ready ? "Local Server Online" : "Local Offline (Fallback)";
      }
    } catch {
      modeBadge.textContent = "Offline";
    }
  }

  function syncSettingsModalFields(selectedProvider, resetValues) {
    const preset = PROVIDER_PRESETS[selectedProvider] || PROVIDER_PRESETS.gemini;
    providerHint.textContent = preset.hint;
    const isGemini = selectedProvider === "gemini";
    localUrlGroup.classList.toggle("hidden", isGemini);
    geminiKeyGroup.classList.toggle("hidden", !isGemini);

    if (resetValues) {
      providerModelInput.value = preset.model;
      providerBaseUrlInput.value = preset.baseUrl;
    } else {
      providerModelInput.value = providerConfig.model || preset.model;
      providerBaseUrlInput.value = providerConfig.baseUrl || preset.baseUrl;
    }
  }

  async function loadCharterModal() {
    try {
      const res = await fetch("/api/charter");
      const c = await res.json();
      const goalsHtml = c.goals_and_objectives.map((g) => `<li>${escapeHtml(g)}</li>`).join("");
      const ethicsHtml = c.ethics_pillars
        .map(
          (p) =>
            `<li><strong>${escapeHtml(p.code)} — ${escapeHtml(p.title)}:</strong> ${escapeHtml(p.summary)}</li>`
        )
        .join("");
      charterBody.innerHTML = `
        <div class="charter-block">
          <h3>Vision</h3>
          <p>${escapeHtml(c.vision)}</p>
        </div>
        <div class="charter-block">
          <h3>Mission</h3>
          <p>${escapeHtml(c.mission)}</p>
        </div>
        <div class="charter-block">
          <h3>BS Computer Engineering Program Goals &amp; Objectives</h3>
          <ul>${goalsHtml}</ul>
        </div>
        <div class="charter-block">
          <h3>Enforced CpE Ethics Pillars</h3>
          <ul>${ethicsHtml}</ul>
        </div>
      `;
    } catch {
      charterBody.innerHTML = "<p>Could not load institutional charter.</p>";
    }
  }

  // --- Lightweight Markdown & Code Renderer ---
  function renderMarkdown(raw) {
    const codeBlocks = [];
    let text = raw.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const safeLang = escapeHtml(lang || "code");
      const safeCode = escapeHtml(code.replace(/\n$/, ""));
      codeBlocks.push(
        `<div class="code-block">
          <div class="code-header">
            <span>${safeLang}</span>
            <button type="button" class="copy-code-btn">Copy</button>
          </div>
          <pre><code>${safeCode}</code></pre>
        </div>`
      );
      return `@@CODE_BLOCK_${idx}@@`;
    });

    text = escapeHtml(text);
    text = text.replace(/^#### (.*)$/gm, "<h4>$1</h4>");
    text = text.replace(/^### (.*)$/gm, "<h3>$1</h3>");
    text = text.replace(/^## (.*)$/gm, "<h2>$1</h2>");
    text = text.replace(/^&gt; (.*)$/gm, "<blockquote>$1</blockquote>");
    text = text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\*(.+?)\*/g, "<em>$1</em>");
    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");

    // Lists
    text = text.replace(/(?:^|\n)((?:[-*] .+(?:\n|$))+)/g, (_, listBlock) => {
      const items = listBlock
        .trim()
        .split("\n")
        .map((line) => `<li>${line.replace(/^[-*] /, "")}</li>`)
        .join("");
      return `<ul>${items}</ul>`;
    });
    text = text.replace(/(?:^|\n)((?:\d+\. .+(?:\n|$))+)/g, (_, listBlock) => {
      const items = listBlock
        .trim()
        .split("\n")
        .map((line) => `<li>${line.replace(/^\d+\. /, "")}</li>`)
        .join("");
      return `<ol>${items}</ol>`;
    });

    text = text
      .split(/\n{2,}/)
      .map((para) => {
        const trimmed = para.trim();
        if (!trimmed) return "";
        if (/^<(h[2-4]|ul|ol|blockquote|div)/.test(trimmed) || trimmed.startsWith("@@CODE_BLOCK_")) {
          return trimmed;
        }
        return `<p>${trimmed.replace(/\n/g, "<br/>")}</p>`;
      })
      .join("");

    codeBlocks.forEach((html, idx) => {
      text = text.replace(`@@CODE_BLOCK_${idx}@@`, html);
    });
    return text;
  }

  function attachCopyHandlers(container) {
    container.querySelectorAll(".copy-code-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const codeEl = btn.closest(".code-block").querySelector("pre code");
        try {
          await navigator.clipboard.writeText(codeEl.textContent);
          btn.textContent = "Copied!";
          setTimeout(() => (btn.textContent = "Copy"), 1500);
        } catch {
          btn.textContent = "Failed";
        }
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function autoResizeTextarea() {
    promptInput.style.height = "auto";
    promptInput.style.height = Math.min(promptInput.scrollHeight, 150) + "px";
  }

  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function loadProviderConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_PROVIDER) || "null");
      if (saved && saved.provider && PROVIDER_PRESETS[saved.provider]) {
        return saved;
      }
    } catch {
      // Ignore corrupt localStorage entry
    }
    return {
      provider: "gemini",
      model: PROVIDER_PRESETS.gemini.model,
      baseUrl: "",
    };
  }

  function loadChats() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY_CHATS) || "[]");
    } catch {
      return [];
    }
  }

  function saveChats() {
    localStorage.setItem(STORAGE_KEY_CHATS, JSON.stringify(chats.slice(0, 20)));
  }
})();
