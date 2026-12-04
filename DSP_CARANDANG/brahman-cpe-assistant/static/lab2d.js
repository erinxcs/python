/**
 * 2D Mini Workspace ("Agent Lab") for Brahman CpE AI Assistant.
 * Renders a blue-and-white circuit lab with 4 interactive stations and
 * an animated 2D Brahman Engineer bot synced to backend SSE states.
 */
class AgentLab2D {
  constructor(canvas, onStationClick) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onStationClick = onStationClick;

    this.width = 380;
    this.height = 320;
    this.setupHiDPI();

    this.stations = {
      intake_desk: {
        id: "intake_desk",
        label: "Intake Desk",
        x: 84,
        y: 64,
        w: 112,
        h: 74,
        color: "#2563eb",
        samplePrompt: "Hello! Introduce yourself and list how you can help me as a UB Brahman CpE student.",
      },
      ethics_gate: {
        id: "ethics_gate",
        label: "Ethics Gate",
        x: 296,
        y: 64,
        w: 112,
        h: 74,
        color: "#0ea5e9",
        samplePrompt: "Explain IEEE and ACM Computer Engineering ethics for AI and IoT projects.",
      },
      manual_library: {
        id: "manual_library",
        label: "Manuals RAG",
        x: 190,
        y: 160,
        w: 102,
        h: 56,
        color: "#0ea5e9",
        samplePrompt: "According to the UB BiCpES CpE Lab Manual, what are the hardware safety rules for ESP32, 220V relays, and RA 10173?",
      },
      code_terminal: {
        id: "code_terminal",
        label: "Code Terminal",
        x: 84,
        y: 256,
        w: 112,
        h: 74,
        color: "#1d4ed8",
        samplePrompt: "Write a clean Python binary search function and analyze its time complexity.",
      },
      hardware_bench: {
        id: "hardware_bench",
        label: "Hardware Bench",
        x: 296,
        y: 256,
        w: 112,
        h: 74,
        color: "#0284c7",
        samplePrompt: "Explain UART vs SPI vs I2C communication protocols for microcontrollers.",
      },
    };

    this.agent = {
      x: this.stations.intake_desk.x,
      y: this.stations.intake_desk.y + 18,
      targetX: this.stations.intake_desk.x,
      targetY: this.stations.intake_desk.y + 18,
      station: "intake_desk",
      phase: "idle", // idle | checking | working | blocked
      ethicsStatus: "PASS", // PASS | GUIDED | FLAGGED
      bubbleText: "Ready!",
    };

    this.tick = 0;
    this.hoveredStation = null;

    this.bindEvents();
    this.loop();
  }

  setupHiDPI() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  bindEvents() {
    const getPos = (evt) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((evt.clientX - rect.left) / rect.width) * this.width,
        y: ((evt.clientY - rect.top) / rect.height) * this.height,
      };
    };

    this.canvas.addEventListener("mousemove", (evt) => {
      const pos = getPos(evt);
      this.hoveredStation = this.hitTestStation(pos.x, pos.y);
    });

    this.canvas.addEventListener("mouseleave", () => {
      this.hoveredStation = null;
    });

    this.canvas.addEventListener("click", (evt) => {
      const pos = getPos(evt);
      const hit = this.hitTestStation(pos.x, pos.y);
      if (hit && typeof this.onStationClick === "function") {
        this.onStationClick(this.stations[hit]);
      }
    });
  }

  hitTestStation(x, y) {
    for (const key of Object.keys(this.stations)) {
      const st = this.stations[key];
      if (Math.abs(x - st.x) <= st.w / 2 && Math.abs(y - st.y) <= st.h / 2) {
        return key;
      }
    }
    return null;
  }

  setState({ station, phase, action, ethicsStatus }) {
    if (station && this.stations[station]) {
      this.agent.station = station;
      this.agent.targetX = this.stations[station].x;
      this.agent.targetY = this.stations[station].y + 20;
    }
    if (phase) this.agent.phase = phase;
    if (ethicsStatus) this.agent.ethicsStatus = ethicsStatus;
    if (action) {
      this.agent.bubbleText =
        action.length > 26 ? `${action.slice(0, 24)}...` : action;
    }
  }

  loop() {
    this.tick += 1;
    this.update();
    this.draw();
    requestAnimationFrame(() => this.loop());
  }

  update() {
    const dx = this.agent.targetX - this.agent.x;
    const dy = this.agent.targetY - this.agent.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1.2) {
      this.agent.x += dx * 0.11;
      this.agent.y += dy * 0.11;
      this.isMoving = true;
    } else {
      this.agent.x = this.agent.targetX;
      this.agent.y = this.agent.targetY;
      this.isMoving = false;
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Lab Background Gradient + Blueprint Grid
    const bg = ctx.createLinearGradient(0, 0, this.width, this.height);
    bg.addColorStop(0, "#eff6ff");
    bg.addColorStop(0.5, "#ffffff");
    bg.addColorStop(1, "#e5f0ff");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = "rgba(37, 99, 235, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 20; x < this.width; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = 20; y < this.height; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }

    // 2. Circuit Floor Traces Connecting Stations
    this.drawTraces(ctx);

    // 3. Draw 5 Stations (4 corners + center Manuals RAG Hub)
    this.drawIntakeDesk(ctx);
    this.drawEthicsGate(ctx);
    this.drawManualLibrary(ctx);
    this.drawCodeTerminal(ctx);
    this.drawHardwareBench(ctx);

    // 4. Draw 2D Brahman Engineer Bot
    this.drawAgent(ctx);
  }

  drawTraces(ctx) {
    const a = this.stations.intake_desk;
    const b = this.stations.ethics_gate;
    const m = this.stations.manual_library;
    const c = this.stations.code_terminal;
    const d = this.stations.hardware_bench;

    const pairs = [
      [a, b],
      [a, m],
      [b, m],
      [m, c],
      [m, d],
      [a, c],
      [b, d],
    ];

    ctx.save();
    for (const [p1, p2] of pairs) {
      ctx.strokeStyle = "rgba(37, 99, 235, 0.2)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Animated pulse dot traveling to active station
    if (this.agent.phase !== "idle") {
      const target = this.stations[this.agent.station];
      const t = (this.tick % 50) / 50;
      const px = a.x + (target.x - a.x) * t;
      const py = a.y + (target.y - a.y) * t;
      ctx.fillStyle = this.agent.phase === "blocked" ? "#ef4444" : "#38bdf8";
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawStationFrame(ctx, st) {
    const isActive = this.agent.station === st.id && this.agent.phase !== "idle";
    const isHovered = this.hoveredStation === st.id;

    ctx.save();
    ctx.fillStyle = isActive ? "#ffffff" : "rgba(255,255,255,0.9)";
    ctx.strokeStyle = isActive
      ? this.agent.phase === "blocked" && st.id === "ethics_gate"
        ? "#ef4444"
        : "#2563eb"
      : isHovered
      ? "#60a5fa"
      : "#cfe0fb";
    ctx.lineWidth = isActive ? 2.2 : 1.3;

    this.roundRect(ctx, st.x - st.w / 2, st.y - st.h / 2, st.w, st.h, 12);
    ctx.fill();
    ctx.stroke();

    // Station label pill
    ctx.fillStyle = isActive ? "#0f4c81" : "#334e6e";
    ctx.font = "600 10.5px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(st.label, st.x, st.y + st.h / 2 - 8);
    ctx.restore();
  }

  drawManualLibrary(ctx) {
    const st = this.stations.manual_library;
    this.drawStationFrame(ctx, st);

    // Three blue PDF/manual cards stacked with subtle pulse when active
    const active = this.agent.station === "manual_library" && this.agent.phase === "working";
    ctx.save();
    const colors = ["#93c5fd", "#3b82f6", "#1d4ed8"];
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      this.roundRect(ctx, st.x - 22 + i * 14, st.y - 19, 12, 19, 2.5);
      ctx.fill();
    });
    if (active) {
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      this.roundRect(ctx, st.x - 26, st.y - 22, 48, 25, 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawIntakeDesk(ctx) {
    const st = this.stations.intake_desk;
    this.drawStationFrame(ctx, st);
    // Desk & Hub Monitor
    ctx.fillStyle = "#1e40af";
    this.roundRect(ctx, st.x - 24, st.y - 26, 48, 26, 5);
    ctx.fill();
    ctx.fillStyle = "#93c5fd";
    ctx.fillRect(st.x - 19, st.y - 21, 38, 16);
    ctx.fillStyle = "#0f4c81";
    ctx.fillRect(st.x - 30, st.y + 3, 60, 7);
  }

  drawEthicsGate(ctx) {
    const st = this.stations.ethics_gate;
    this.drawStationFrame(ctx, st);

    let gateColor = "#0ea5e9";
    if (this.agent.phase === "blocked") gateColor = "#ef4444";
    else if (this.agent.ethicsStatus === "GUIDED" && this.agent.phase !== "idle") gateColor = "#f59e0b";
    else if (this.agent.station === "ethics_gate" && this.agent.phase === "checking") gateColor = "#10b981";

    // Archway pillars
    ctx.fillStyle = "#0f4c81";
    ctx.fillRect(st.x - 26, st.y - 26, 7, 34);
    ctx.fillRect(st.x + 19, st.y - 26, 7, 34);
    ctx.fillRect(st.x - 28, st.y - 30, 56, 7);

    // Shield & animated scan line
    ctx.fillStyle = gateColor;
    ctx.beginPath();
    ctx.arc(st.x, st.y - 12, 9, 0, Math.PI * 2);
    ctx.fill();

    const scanY = st.y - 22 + ((Math.sin(this.tick * 0.12) + 1) * 0.5) * 24;
    ctx.strokeStyle = gateColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(st.x - 17, scanY);
    ctx.lineTo(st.x + 17, scanY);
    ctx.stroke();
  }

  drawCodeTerminal(ctx) {
    const st = this.stations.code_terminal;
    this.drawStationFrame(ctx, st);

    // Dual Monitors
    ctx.fillStyle = "#0a192f";
    this.roundRect(ctx, st.x - 34, st.y - 28, 32, 24, 4);
    ctx.fill();
    this.roundRect(ctx, st.x + 2, st.y - 28, 32, 24, 4);
    ctx.fill();

    // Animated scrolling code lines
    const active = this.agent.station === "code_terminal" && this.agent.phase === "working";
    const offset = active ? (this.tick >> 2) % 3 : 0;
    ctx.fillStyle = active ? "#38bdf8" : "#60a5fa";
    for (let i = 0; i < 3; i++) {
      const w1 = 14 + ((i + offset) % 3) * 5;
      const w2 = 12 + ((i + 1 + offset) % 3) * 6;
      ctx.fillRect(st.x - 30, st.y - 23 + i * 6, w1, 2.5);
      ctx.fillRect(st.x + 6, st.y - 23 + i * 6, w2, 2.5);
    }

    // Keyboard bar
    ctx.fillStyle = "#93c5fd";
    ctx.fillRect(st.x - 22, st.y + 1, 44, 5);
  }

  drawHardwareBench(ctx) {
    const st = this.stations.hardware_bench;
    this.drawStationFrame(ctx, st);

    // Oscilloscope screen
    ctx.fillStyle = "#08203e";
    this.roundRect(ctx, st.x - 32, st.y - 28, 34, 24, 4);
    ctx.fill();

    // Live sine wave
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let px = 0; px <= 28; px += 2) {
      const wy =
        st.y - 16 + Math.sin((px + this.tick * 0.6) * 0.35) * (this.agent.station === "hardware_bench" ? 6 : 3);
      if (px === 0) ctx.moveTo(st.x - 29 + px, wy);
      else ctx.lineTo(st.x - 29 + px, wy);
    }
    ctx.stroke();

    // Microcontroller IC + blinking LEDs
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(st.x + 8, st.y - 24, 22, 18);
    const ledOn = Math.floor(this.tick / 18) % 2 === 0;
    ctx.fillStyle = ledOn ? "#38bdf8" : "#1d4ed8";
    ctx.beginPath();
    ctx.arc(st.x + 14, st.y - 15, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = !ledOn ? "#fbbf24" : "#1d4ed8";
    ctx.beginPath();
    ctx.arc(st.x + 23, st.y - 15, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawAgent(ctx) {
    const bob = this.isMoving
      ? Math.abs(Math.sin(this.tick * 0.28)) * 4
      : Math.sin(this.tick * 0.08) * 1.6;

    const ax = this.agent.x;
    const ay = this.agent.y - bob;

    ctx.save();

    // Shadow
    ctx.fillStyle = "rgba(15, 76, 129, 0.16)";
    ctx.beginPath();
    ctx.ellipse(this.agent.x, this.agent.y + 13, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Antenna
    ctx.strokeStyle = "#0f4c81";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay - 16);
    ctx.lineTo(ax, ay - 23);
    ctx.stroke();

    ctx.fillStyle =
      this.agent.phase === "blocked"
        ? "#ef4444"
        : this.agent.phase === "idle"
        ? "#60a5fa"
        : "#22d3ee";
    ctx.beginPath();
    ctx.arc(ax, ay - 24, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0f4c81";
    ctx.lineWidth = 2;
    this.roundRect(ctx, ax - 11, ay - 1, 22, 13, 6);
    ctx.fill();
    ctx.stroke();

    // Blue UB BiCpES Tie / Badge
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(ax - 3, ay + 2, 6, 7);

    // Head
    ctx.fillStyle = "#1d64d8";
    this.roundRect(ctx, ax - 13, ay - 17, 26, 17, 7);
    ctx.fill();

    // Visor
    ctx.fillStyle = "#071931";
    this.roundRect(ctx, ax - 9.5, ay - 13, 19, 9, 4);
    ctx.fill();

    // Glowing Eyes
    ctx.fillStyle = this.agent.phase === "blocked" ? "#f87171" : "#38bdf8";
    ctx.beginPath();
    ctx.arc(ax - 4.2, ay - 8.5, 2, 0, Math.PI * 2);
    ctx.arc(ax + 4.2, ay - 8.5, 2, 0, Math.PI * 2);
    ctx.fill();

    // Floating speech bubble
    const label = this.agent.bubbleText || "Ready!";
    ctx.font = "600 10px Segoe UI, sans-serif";
    const textW = Math.min(ctx.measureText(label).width + 16, 176);
    const bx = Math.max(8, Math.min(this.width - textW - 8, ax - textW / 2));
    const by = Math.max(6, ay - 48);

    ctx.fillStyle = "rgba(10, 37, 64, 0.92)";
    this.roundRect(ctx, bx, by, textW, 20, 8);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(label, bx + textW / 2, by + 13.5, textW - 10);

    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

window.AgentLab2D = AgentLab2D;
