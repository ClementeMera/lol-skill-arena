/**
 * Main client controller for LoL Skill Arena.
 * Zero-lag native cursor, cached getBoundingClientRect() on resize/scroll,
 * pointermove/pointerdown direct coordinate mapping, 60+ FPS deltaTime loop,
 * Data Dragon asset preloading, and SQLite persistence.
 */

import { soundEngine } from "/sound.js";
import { EffectsManager, drawArenaFloor } from "/hud.js";
import { KitingMode } from "/modes/kiting.js";
import { DodgeMode } from "/modes/dodge.js";
import { SmiteMode } from "/modes/smite.js";
import { MacroMode } from "/modes/macro.js";

const DEFAULT_KEYBINDS = {
  attackMove: "a",
  smite: "d",
  quickAttackMove: true,
};

const MODE_CONFIG = {
  kiting: {
    name: "Kiting & Orb-Walking Arena",
    shortName: "Kiting & Orb-Walk",
    eyebrow: "MECÁNICAS DE ADC · 45 SEGUNDOS",
    desc: "Mantén la distancia contra un luchador cuerpo a cuerpo mientras maximizas tu DPS cancelando la animación posterior (orb-walking) justo cuando la barra de wind-up llega al borde.",
    tips: [
      "Clic derecho en el suelo para moverte al instante y mantener distancia.",
      "Presiona Attack Move (A) para disparar de forma instantánea al objetivo (o clic derecho directo sobre el enemigo).",
      "El wind-up es el 20% del ciclo de ataque: en cuanto sale el proyectil, muévete de inmediato sin penalización.",
    ],
    difficultyLabel: "Velocidad de Ataque",
    difficulties: [
      { id: "early", label: "Early Game (1.15 AS)", as: 1.15 },
      { id: "mid", label: "Mid Game (1.75 AS)", as: 1.75 },
      { id: "late", label: "Late Game (2.40 AS)", as: 2.4 },
    ],
    defaultDifficulty: "mid",
    ctor: KitingMode,
  },
  dodge: {
    name: "Skillshot Dodge & Reaction",
    shortName: "Skillshot Dodge",
    eyebrow: "REFLEJOS Y POSICIONAMIENTO · 60 SEGUNDOS",
    desc: "Sobrevive en el río de midlane manteniendo movimiento fluido y preciso con clic derecho mientras esquivas tiros de habilidad telegrafiados de múltiples ángulos.",
    tips: [
      "Clic derecho para esquivar en perpendicular a la trayectoria de los proyectiles.",
      "Anticipa el telegrafiado de rayos de Lux, ganchos de Blitz/Thresh, disparos de Ezreal y abanicos.",
      "Tu tiempo de reacción se mide desde que aparece un skillshot amenazante hasta tu clic evasivo.",
    ],
    difficultyLabel: "Intensidad",
    difficulties: [
      { id: "normal", label: "Normal" },
      { id: "soloq", label: "Ranked SoloQ" },
      { id: "challenger", label: "Challenger" },
    ],
    defaultDifficulty: "soloq",
    ctor: DodgeMode,
  },
  smite: {
    name: "Smite Fight Simulator",
    shortName: "Smite Fight",
    eyebrow: "DUELO DE OBJETIVOS · 5 RONDAS",
    desc: "Asegura 5 objetivos seguidos (Barón Nashor y Dragón Anciano) bajo ráfagas de daño impredecibles de aliados y enemigos. Lanza Aplastar en cuanto la vida baje del umbral letal.",
    tips: [
      "Observa la línea dorada del umbral en la barra gigante de vida del jefe.",
      "Anticipa ráfagas repentinas de habilidades; el jungla enemigo intentará robártelo si tardas.",
      "Presiona tu tecla de Smite (por defecto D) justo al cruzar el umbral para un Smite perfecto.",
    ],
    difficultyLabel: "Umbral de Smite",
    difficulties: [
      { id: "600", label: "600 HP (Early)" },
      { id: "900", label: "900 HP (Mid)" },
      { id: "1200", label: "1200 HP (Full)" },
    ],
    defaultDifficulty: "900",
    ctor: SmiteMode,
  },
  macro: {
    name: "Last-Hit + Map Awareness Trainer",
    shortName: "Last-Hit + Mapa",
    eyebrow: "MULTITAREA & VISIÓN · 60 SEGUNDOS",
    desc: "Entrena el farmeo bajo presión mientras vigilas el minimapa táctico. Da el último golpe a cada súbdito y alerta de inmediato cuando el jungla enemigo asome por el mapa.",
    tips: [
      "Usa clic derecho sobre un súbdito o Attack Move (A) cuando su vida baje de la marca blanca letal.",
      "Vigila el minimapa inferior derecho: el jungla enemigo aparece solo 1.5 segundos en una de 4 zonas.",
      "Presiona las teclas 1–4 o haz clic izquierdo en esa zona del minimapa para lanzar el Danger Ping.",
    ],
    difficultyLabel: "Presión Macro",
    difficulties: [
      { id: "oro", label: "Oro" },
      { id: "diamante", label: "Diamante" },
      { id: "challenger", label: "Challenger" },
    ],
    defaultDifficulty: "diamante",
    ctor: MacroMode,
  },
};

class ArenaApp {
  constructor() {
    this.canvas = document.getElementById("arenaCanvas");
    this.ctx = this.canvas.getContext("2d", { alpha: false });

    this.assets = null;
    this.images = new Map();
    this.effects = new EffectsManager();

    this.currentModeId = "kiting";
    this.difficultyByMode = {
      kiting: "mid",
      dodge: "soloq",
      smite: "900",
      macro: "diamante",
    };
    this.selectedChampionId = localStorage.getItem("lol_arena_champ") || "Jinx";
    this.playerName = localStorage.getItem("lol_arena_player") || "Invocador";
    this.keybinds = this._loadKeybinds();

    this.activeSession = null;
    this.isRunning = false;
    this.rafId = null;
    this.lastFrameTime = 0;

    // Cached bounding rect for 0-overhead mouse coordinate mapping
    this.canvasRect = { left: 0, top: 0, scaleX: 1, scaleY: 1 };
    this.mouse = { x: this.canvas.width / 2, y: this.canvas.height / 2, inside: false };
    this.cursorState = "default";

    this.lbTab = "top10";
    this.latestLeaderboard = null;
    this.listeningBindKey = null;

    this._cacheDom();
    this._updateCanvasRect();
    this._bindEvents();
    this._initAudioUi();
    this._renderBriefing();
    this._renderKeyHints();
    this._startIdleRender();

    this.bootstrap();
  }

  _cacheDom() {
    this.dom = {
      patchBadge: document.getElementById("patchBadge"),
      playerNameInput: document.getElementById("playerNameInput"),
      muteBtn: document.getElementById("muteBtn"),
      muteIcon: document.getElementById("muteIcon"),
      volumeSlider: document.getElementById("volumeSlider"),
      openKeybindsBtn: document.getElementById("openKeybindsBtn"),
      modeTabs: document.getElementById("modeTabs"),
      championSelector: document.getElementById("championSelector"),
      difficultyLabel: document.getElementById("difficultyLabel"),
      difficultySelector: document.getElementById("difficultySelector"),
      sessionStatusDot: document.getElementById("sessionStatusDot"),
      sessionStatusText: document.getElementById("sessionStatusText"),
      toolbarKeyHints: document.getElementById("toolbarKeyHints"),
      restartBtn: document.getElementById("restartBtn"),
      stopBtn: document.getElementById("stopBtn"),
      briefingOverlay: document.getElementById("briefingOverlay"),
      briefingEyebrow: document.getElementById("briefingEyebrow"),
      briefingTitle: document.getElementById("briefingTitle"),
      briefingDesc: document.getElementById("briefingDesc"),
      briefingTips: document.getElementById("briefingTips"),
      startSessionBtn: document.getElementById("startSessionBtn"),
      summaryOverlay: document.getElementById("summaryOverlay"),
      summaryModeLabel: document.getElementById("summaryModeLabel"),
      summaryHeadline: document.getElementById("summaryHeadline"),
      summaryGrade: document.getElementById("summaryGrade"),
      summaryScore: document.getElementById("summaryScore"),
      summaryPbValue: document.getElementById("summaryPbValue"),
      summaryPbDelta: document.getElementById("summaryPbDelta"),
      summaryMetricsGrid: document.getElementById("summaryMetricsGrid"),
      summarySaveStatus: document.getElementById("summarySaveStatus"),
      playAgainBtn: document.getElementById("playAgainBtn"),
      backToBriefingBtn: document.getElementById("backToBriefingBtn"),
      leaderboardModeName: document.getElementById("leaderboardModeName"),
      sidebarPbChip: document.getElementById("sidebarPbChip"),
      leaderboardList: document.getElementById("leaderboardList"),
      keybindsModal: document.getElementById("keybindsModal"),
      closeKeybindsBtn: document.getElementById("closeKeybindsBtn"),
      saveKeybindsBtn: document.getElementById("saveKeybindsBtn"),
      resetKeybindsBtn: document.getElementById("resetKeybindsBtn"),
      quickAttackMoveToggle: document.getElementById("quickAttackMoveToggle"),
    };

    this.dom.playerNameInput.value = this.playerName;
  }

  _updateCanvasRect() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.canvasRect.left = rect.left;
      this.canvasRect.top = rect.top;
      this.canvasRect.scaleX = this.canvas.width / rect.width;
      this.canvasRect.scaleY = this.canvas.height / rect.height;
    }
  }

  setNativeCursor(mode) {
    const next = mode === "crosshair" ? "crosshair" : "default";
    if (this.cursorState !== next) {
      this.cursorState = next;
      this.canvas.classList.toggle("cursor-crosshair", next === "crosshair");
    }
  }

  _loadKeybinds() {
    try {
      const saved = JSON.parse(localStorage.getItem("lol_arena_keybinds_v2") || "{}");
      return {
        attackMove: saved.attackMove || DEFAULT_KEYBINDS.attackMove,
        smite: saved.smite || DEFAULT_KEYBINDS.smite,
        quickAttackMove:
          typeof saved.quickAttackMove === "boolean"
            ? saved.quickAttackMove
            : DEFAULT_KEYBINDS.quickAttackMove,
      };
    } catch {
      return { ...DEFAULT_KEYBINDS };
    }
  }

  _saveKeybinds() {
    localStorage.setItem("lol_arena_keybinds_v2", JSON.stringify(this.keybinds));
    this._renderKeyHints();
    this._syncKeybindModalUi();
  }

  _initAudioUi() {
    this.dom.volumeSlider.value = String(soundEngine.volume);
    this.dom.muteIcon.textContent = soundEngine.muted ? "🔇" : "🔊";

    this.dom.muteBtn.addEventListener("click", () => {
      soundEngine.unlock();
      const muted = soundEngine.toggleMute();
      this.dom.muteIcon.textContent = muted ? "🔇" : "🔊";
    });

    this.dom.volumeSlider.addEventListener("input", (e) => {
      soundEngine.unlock();
      const vol = Number(e.target.value);
      soundEngine.setVolume(vol);
      if (vol > 0 && soundEngine.muted) {
        soundEngine.setMuted(false);
        this.dom.muteIcon.textContent = "🔊";
      }
    });
  }

  async bootstrap() {
    try {
      const res = await fetch("/api/assets");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.assets = await res.json();
      this.dom.patchBadge.textContent = `Parche ${this.assets.version}`;
      this._preloadAllImages(this.assets);
      this._renderChampionSelector();
    } catch (err) {
      console.error("Error cargando activos de Data Dragon:", err);
      this.dom.patchBadge.textContent = "Modo Offline";
      this._renderChampionSelector();
    }

    this._renderDifficultySelector();
    this._updateCanvasRect();
    await this.refreshLeaderboard();
  }

  _preloadImage(key, url) {
    if (!url || this.images.has(key)) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    this.images.set(key, img);
  }

  _preloadAllImages(assets) {
    if (!assets) return;
    Object.entries(assets.champions?.by_id || {}).forEach(([id, url]) => {
      this._preloadImage(`champ:${id}`, url);
    });
    if (assets.spells?.smite?.image) {
      this._preloadImage("spell:smite", assets.spells.smite.image);
    }
    Object.entries(assets.items || {}).forEach(([key, item]) => {
      this._preloadImage(`item:${key}`, item.image);
    });
  }

  getImage(key) {
    return this.images.get(key) || null;
  }

  getSelectedChampion() {
    const list = this.assets?.champions?.playable || [
      { id: "Jinx", name: "Jinx" },
      { id: "Ezreal", name: "Ezreal" },
      { id: "Kaisa", name: "Kai'Sa" },
      { id: "Vayne", name: "Vayne" },
      { id: "Ashe", name: "Ashe" },
    ];
    return list.find((c) => c.id === this.selectedChampionId) || list[0];
  }

  _renderChampionSelector() {
    const champs = this.assets?.champions?.playable || [
      { id: "Jinx", name: "Jinx", image: "" },
      { id: "Ezreal", name: "Ezreal", image: "" },
      { id: "Kaisa", name: "Kai'Sa", image: "" },
      { id: "Vayne", name: "Vayne", image: "" },
      { id: "Ashe", name: "Ashe", image: "" },
    ];
    this.dom.championSelector.innerHTML = "";
    champs.forEach((champ) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `champ-chip ${champ.id === this.selectedChampionId ? "active" : ""}`;
      btn.innerHTML = `
        ${champ.image ? `<img src="${champ.image}" alt="${champ.name}" />` : ""}
        <span>${champ.name}</span>
      `;
      btn.addEventListener("click", () => {
        this.selectedChampionId = champ.id;
        localStorage.setItem("lol_arena_champ", champ.id);
        this._renderChampionSelector();
      });
      this.dom.championSelector.appendChild(btn);
    });
  }

  _renderDifficultySelector() {
    const cfg = MODE_CONFIG[this.currentModeId];
    this.dom.difficultyLabel.textContent = cfg.difficultyLabel;
    this.dom.difficultySelector.innerHTML = "";
    const activeDiff = this.difficultyByMode[this.currentModeId] || cfg.defaultDifficulty;

    cfg.difficulties.forEach((diff) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `diff-pill ${diff.id === activeDiff ? "active" : ""}`;
      btn.textContent = diff.label;
      btn.addEventListener("click", () => {
        this.difficultyByMode[this.currentModeId] = diff.id;
        this._renderDifficultySelector();
        if (this.isRunning) {
          this.startCurrentMode();
        }
      });
      this.dom.difficultySelector.appendChild(btn);
    });
  }

  _renderBriefing() {
    const cfg = MODE_CONFIG[this.currentModeId];
    this.dom.briefingEyebrow.textContent = cfg.eyebrow;
    this.dom.briefingTitle.textContent = cfg.name;
    this.dom.briefingDesc.textContent = cfg.desc;
    this.dom.briefingTips.innerHTML = cfg.tips.map((t) => `<li>${t}</li>`).join("");
    this.dom.leaderboardModeName.textContent = cfg.shortName;
  }

  _renderKeyHints() {
    const kb = this.keybinds;
    const chips = [`<span class="key-chip"><kbd>RMB</kbd>Mover</span>`];
    if (this.currentModeId === "kiting" || this.currentModeId === "macro") {
      chips.push(`<span class="key-chip"><kbd>${kb.attackMove.toUpperCase()}</kbd>Attack Move</span>`);
    }
    if (this.currentModeId === "smite") {
      chips.push(`<span class="key-chip"><kbd>${kb.smite.toUpperCase()}</kbd>Smite</span>`);
    }
    if (this.currentModeId === "macro") {
      chips.push(`<span class="key-chip"><kbd>1-4</kbd>Ping Mapa</span>`);
    }
    this.dom.toolbarKeyHints.innerHTML = chips.join("");
  }

  _bindEvents() {
    // Recompute cached canvas rect only on resize/scroll — never during pointermove
    const refreshRect = () => this._updateCanvasRect();
    window.addEventListener("resize", refreshRect, { passive: true });
    window.addEventListener("scroll", refreshRect, { passive: true });
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(refreshRect);
      ro.observe(this.canvas);
    }

    // Player name persistence
    this.dom.playerNameInput.addEventListener("input", (e) => {
      this.playerName = e.target.value.trim() || "Invocador";
      localStorage.setItem("lol_arena_player", this.playerName);
    });
    this.dom.playerNameInput.addEventListener("blur", () => {
      this.refreshLeaderboard();
    });

    // Mode tabs
    this.dom.modeTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".mode-tab");
      if (!btn) return;
      const mode = btn.dataset.mode;
      if (!mode || mode === this.currentModeId) return;
      this.selectMode(mode);
    });

    // Session buttons
    this.dom.startSessionBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.startCurrentMode();
    });
    this.dom.playAgainBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.startCurrentMode();
    });
    this.dom.backToBriefingBtn.addEventListener("click", () => {
      this.stopCurrentMode(false);
    });
    this.dom.restartBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.startCurrentMode();
    });
    this.dom.stopBtn.addEventListener("click", () => {
      this.stopCurrentMode(false);
    });

    // Leaderboard tabs
    document.querySelectorAll(".lb-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".lb-tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.lbTab = btn.dataset.lbTab;
        this._renderLeaderboard();
      });
    });

    // Keybind modal
    this.dom.openKeybindsBtn.addEventListener("click", () => {
      this._syncKeybindModalUi();
      this.dom.keybindsModal.classList.remove("hidden");
    });
    const closeModal = () => {
      this.listeningBindKey = null;
      this._syncKeybindModalUi();
      this.dom.keybindsModal.classList.add("hidden");
    };
    this.dom.closeKeybindsBtn.addEventListener("click", closeModal);
    this.dom.saveKeybindsBtn.addEventListener("click", closeModal);
    this.dom.resetKeybindsBtn.addEventListener("click", () => {
      this.keybinds = { ...DEFAULT_KEYBINDS };
      this._saveKeybinds();
    });
    this.dom.quickAttackMoveToggle.addEventListener("change", (e) => {
      this.keybinds.quickAttackMove = Boolean(e.target.checked);
      this._saveKeybinds();
    });

    document.querySelectorAll(".key-capture-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.listeningBindKey = btn.dataset.bind;
        this._syncKeybindModalUi();
      });
    });

    // Block context menu on Canvas so right-click works like League of Legends
    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      return false;
    });

    // Direct zero-layout coordinate read using cached canvasRect
    this.canvas.addEventListener(
      "pointermove",
      (e) => {
        const r = this.canvasRect;
        this.mouse.x = (e.clientX - r.left) * r.scaleX;
        this.mouse.y = (e.clientY - r.top) * r.scaleY;
        this.mouse.inside = true;
        if (this.isRunning && this.activeSession?.onMouseMove) {
          this.activeSession.onMouseMove(this.mouse.x, this.mouse.y);
        }
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      "pointerleave",
      () => {
        this.mouse.inside = false;
      },
      { passive: true }
    );

    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.isRunning || !this.activeSession) return;
      soundEngine.unlock();
      if (e.button === 2) {
        e.preventDefault();
      }
      const r = this.canvasRect;
      const x = (e.clientX - r.left) * r.scaleX;
      const y = (e.clientY - r.top) * r.scaleY;
      this.mouse.x = x;
      this.mouse.y = y;
      this.mouse.inside = true;
      this.activeSession.onMouseDown?.(e.button, x, y);
    });

    window.addEventListener("keydown", (e) => {
      if (this.listeningBindKey) {
        e.preventDefault();
        if (e.key === "Escape") {
          this.listeningBindKey = null;
          this._syncKeybindModalUi();
          return;
        }
        const normalized = e.key.toLowerCase();
        if (normalized.length === 1 && /[a-z0-9]/.test(normalized)) {
          this.keybinds[this.listeningBindKey] = normalized;
          this.listeningBindKey = null;
          this._saveKeybinds();
        }
        return;
      }

      if (document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
        return;
      }

      if (!this.isRunning || !this.activeSession) return;

      const key = e.key.toLowerCase();
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        e.preventDefault();
      }
      soundEngine.unlock();
      this.activeSession.onKeyDown?.(key, e);
    });
  }

  _syncKeybindModalUi() {
    document.querySelectorAll(".key-capture-btn").forEach((btn) => {
      const bind = btn.dataset.bind;
      const isListening = this.listeningBindKey === bind;
      btn.classList.toggle("listening", isListening);
      btn.textContent = isListening ? "..." : String(this.keybinds[bind] || "").toUpperCase();
    });
    this.dom.quickAttackMoveToggle.checked = Boolean(this.keybinds.quickAttackMove);
  }

  selectMode(modeId) {
    if (this.isRunning) {
      this.stopCurrentMode(false);
    }
    this.currentModeId = modeId;
    document.querySelectorAll(".mode-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === modeId);
    });
    this._renderDifficultySelector();
    this._renderBriefing();
    this._renderKeyHints();
    this.dom.summaryOverlay.classList.add("hidden");
    this.dom.briefingOverlay.classList.remove("hidden");
    this.refreshLeaderboard();
  }

  _buildModeContext() {
    const champ = this.getSelectedChampion();
    return {
      canvas: this.canvas,
      width: this.canvas.width,
      height: this.canvas.height,
      difficulty: this.difficultyByMode[this.currentModeId],
      champion: champ,
      assets: this.assets,
      getImage: (key) => this.getImage(key),
      sound: soundEngine,
      effects: this.effects,
      keybinds: this.keybinds,
      mouse: this.mouse,
      setCursor: (mode) => this.setNativeCursor(mode),
      onFinish: (result) => this.handleSessionComplete(result),
    };
  }

  startCurrentMode() {
    this._updateCanvasRect();
    const cfg = MODE_CONFIG[this.currentModeId];
    this.effects.clear();
    this.setNativeCursor("default");
    this.activeSession = new cfg.ctor(this._buildModeContext());
    this.isRunning = true;
    this.lastFrameTime = performance.now();

    this.dom.briefingOverlay.classList.add("hidden");
    this.dom.summaryOverlay.classList.add("hidden");
    this.dom.restartBtn.disabled = false;
    this.dom.stopBtn.disabled = false;
    this.dom.sessionStatusDot.classList.add("running");
    this.dom.sessionStatusText.textContent = `En curso · ${cfg.shortName}`;

    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame((ts) => this._loop(ts));
  }

  stopCurrentMode(showSummary = false) {
    this.isRunning = false;
    this.activeSession = null;
    this.setNativeCursor("default");
    this.dom.restartBtn.disabled = true;
    this.dom.stopBtn.disabled = true;
    this.dom.sessionStatusDot.classList.remove("running");
    this.dom.sessionStatusText.textContent = "Listo para iniciar";

    if (!showSummary) {
      this.dom.summaryOverlay.classList.add("hidden");
      this.dom.briefingOverlay.classList.remove("hidden");
      this._startIdleRender();
    }
  }

  _startIdleRender() {
    drawArenaFloor(this.ctx, this.canvas.width, this.canvas.height, "hextech");
  }

  _loop(timestamp) {
    if (!this.isRunning || !this.activeSession) return;

    const rawDt = (timestamp - this.lastFrameTime) / 1000;
    this.lastFrameTime = timestamp;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.effects.update(dt);
    this.activeSession.update(dt);

    if (!this.isRunning || !this.activeSession) return;

    this.activeSession.render(this.ctx);

    this.rafId = requestAnimationFrame((ts) => this._loop(ts));
  }

  async handleSessionComplete(result) {
    this.isRunning = false;
    this.setNativeCursor("default");
    this.dom.restartBtn.disabled = false;
    this.dom.stopBtn.disabled = true;
    this.dom.sessionStatusDot.classList.remove("running");
    this.dom.sessionStatusText.textContent = "Sesión finalizada";

    const cfg = MODE_CONFIG[this.currentModeId];
    const score = Math.max(0, Math.round(result.score || 0));

    this.dom.summaryModeLabel.textContent = `${cfg.shortName.toUpperCase()} · ${String(result.difficultyLabel || this.difficultyByMode[this.currentModeId]).toUpperCase()}`;
    this.dom.summaryHeadline.textContent = result.headline || "Resumen de Rendimiento";
    this.dom.summaryGrade.textContent = result.grade || "A";
    this.dom.summaryScore.textContent = score.toLocaleString("es-ES");

    this.dom.summaryMetricsGrid.innerHTML = (result.displayMetrics || [])
      .map(
        (m) => `
          <div class="metric-card">
            <span class="metric-label">${m.label}</span>
            <span class="metric-value">${m.value}</span>
          </div>
        `
      )
      .join("");

    this.dom.summaryPbValue.textContent = "...";
    this.dom.summaryPbDelta.textContent = "";
    this.dom.summarySaveStatus.textContent = "Guardando resultado en SQLite...";
    this.dom.summaryOverlay.classList.remove("hidden");

    const playerName = this.dom.playerNameInput.value.trim() || "Invocador";
    this.playerName = playerName;
    localStorage.setItem("lol_arena_player", playerName);

    try {
      const response = await fetch("/api/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_name: playerName,
          mode: this.currentModeId,
          difficulty: String(result.difficultyLabel || this.difficultyByMode[this.currentModeId]),
          score,
          metrics_json: result.metrics || {},
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const saved = await response.json();

      const pb = Math.round(saved.personal_best ?? score);
      this.dom.summaryPbValue.textContent = pb.toLocaleString("es-ES");

      if (saved.is_new_record) {
        const prev = saved.previous_best !== null ? Math.round(saved.previous_best) : null;
        this.dom.summaryPbDelta.className = "pb-delta";
        this.dom.summaryPbDelta.textContent =
          prev !== null ? `★ ¡NUEVO RÉCORD! (+${score - prev})` : "★ ¡PRIMER RÉCORD PERSONAL!";
        soundEngine.playSessionEnd(true);
      } else {
        const diff = pb - score;
        this.dom.summaryPbDelta.className = "pb-delta below";
        this.dom.summaryPbDelta.textContent = `A ${diff.toLocaleString("es-ES")} pts de tu récord`;
        soundEngine.playSessionEnd(false);
      }

      this.dom.summarySaveStatus.textContent = `✓ Resultado guardado en data/arena.db (#${saved.id})`;
      await this.refreshLeaderboard();
    } catch (err) {
      console.error("No se pudo guardar el puntaje:", err);
      this.dom.summarySaveStatus.textContent = "⚠ No se pudo guardar en el servidor.";
      soundEngine.playSessionEnd(false);
    }
  }

  async refreshLeaderboard() {
    try {
      const playerQuery = encodeURIComponent(this.playerName || "Invocador");
      const res = await fetch(`/api/leaderboard/${this.currentModeId}?player_name=${playerQuery}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.latestLeaderboard = await res.json();
      this._renderLeaderboard();
    } catch (err) {
      console.error("Error cargando leaderboard:", err);
      this.dom.leaderboardList.innerHTML = `<div class="lb-empty">Sin conexión con el servidor.</div>`;
    }
  }

  _renderLeaderboard() {
    const data = this.latestLeaderboard;
    if (!data) return;

    const pb = data.personal_best;
    this.dom.sidebarPbChip.textContent = pb
      ? `PB: ${Math.round(pb.score).toLocaleString("es-ES")}`
      : "PB: —";

    const rows = this.lbTab === "top10" ? data.top10 || [] : data.recent || [];
    if (!rows.length) {
      this.dom.leaderboardList.innerHTML = `
        <div class="lb-empty">
          Aún no hay partidas registradas en este modo.<br />¡Completa tu primera sesión!
        </div>
      `;
      return;
    }

    this.dom.leaderboardList.innerHTML = rows
      .map((row, idx) => {
        const rankLabel = this.lbTab === "top10" ? `#${idx + 1}` : "•";
        const rankClass = this.lbTab === "top10" && idx === 0 ? "rank-1" : "";
        const dateStr = row.created_at
          ? new Date(row.created_at).toLocaleTimeString("es-ES", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "";
        return `
          <div class="lb-row ${rankClass}">
            <div class="lb-rank">${rankLabel}</div>
            <div>
              <div class="lb-player">${this._escapeHtml(row.player_name)}</div>
              <div class="lb-meta">${this._escapeHtml(row.difficulty)} · ${dateStr}</div>
            </div>
            <div class="lb-score">${Math.round(row.score).toLocaleString("es-ES")}</div>
          </div>
        `;
      })
      .join("");
  }

  _escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new ArenaApp();
});
