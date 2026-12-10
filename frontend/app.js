/**
 * Controlador principal del cliente — Arena de Entrenamiento LoL.
 * Cursor nativo sin lag, getBoundingClientRect() cacheado en resize/scroll,
 * mapeo directo con pointermove/pointerdown, bucle 60+ FPS y persistencia SQLite.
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
    name: "Kittear",
    shortName: "Kittear",
    eyebrow: "MECÁNICAS DE TIRADOR · 45 SEGUNDOS",
    desc: "Pegá y movete sin perder DPS mientras mantenés distancia de Darius cancelando la animación justa al terminar el ataque.",
    controls: (kb) => [
      { key: kb.attackMove.toUpperCase(), label: "Ataque rápido" },
      { key: "Clic der.", label: "Moverse / Atacar a Darius" },
    ],
    tips: [
      "Hacé clic derecho en el suelo para moverte al instante apenas sale el proyectil.",
      "Presioná la tecla de ataque para disparar automáticamente sin caminar hacia el enemigo.",
      "Si te movés antes de que se llene la barra de casteo (20%), cancelás el básico y sumás un Fallo.",
    ],
    difficultyLabel: "Dificultad",
    difficulties: [
      { id: "early", label: "Fácil · Early (1.15 VA)", as: 1.15 },
      { id: "mid", label: "Normal · Mid (1.75 VA)", as: 1.75 },
      { id: "late", label: "Difícil · Late (2.40 VA)", as: 2.4 },
    ],
    defaultDifficulty: "mid",
    ctor: KitingMode,
  },
  dodge: {
    name: "Dodgear",
    shortName: "Dodgear",
    eyebrow: "REFLEJOS EN EL RÍO · 60 SEGUNDOS",
    desc: "Esquivá tiros de habilidad telegrafiados en el río usando únicamente clics derechos limpios y cambios rápidos de dirección.",
    controls: () => [{ key: "Clic der.", label: "Moverse y esquivar" }],
    tips: [
      "Movete en perpendicular a las líneas de aviso para salir rápido del área de impacto.",
      "Esquivá disparos de Ezreal, ganchos de Blitzcrank/Thresh, rayos de Lux y abanicos.",
      "Tu tiempo de reacción se mide desde que aparece la amenaza hasta tu clic evasivo.",
    ],
    difficultyLabel: "Dificultad",
    difficulties: [
      { id: "normal", label: "Fácil" },
      { id: "soloq", label: "Normal" },
      { id: "challenger", label: "Retador" },
    ],
    defaultDifficulty: "soloq",
    ctor: DodgeMode,
  },
  smite: {
    name: "Smitear",
    shortName: "Smitear",
    eyebrow: "DUELO DE OBJETIVOS · 5 RONDAS",
    desc: "Asegurá Barón Nashor y Dragón Anciano bajo ráfagas de daño impredecibles antes de que el jungla rival los robe.",
    controls: (kb) => [
      { key: `${kb.smite.toUpperCase()} / F`, label: "Lanzar Smite" },
      { key: "Clic izq.", label: "Smite directo al objetivo" },
    ],
    tips: [
      "Seguí la marca dorada en la barra gigante superior que indica el umbral exacto de Smite.",
      "Leé las ráfagas de habilidades: si tirás Smite antes de tiempo, el jungla rival lo asegura.",
      "Cuanto más rápido reacciones al entrar en rango letal, mayor será tu Puntaje.",
    ],
    difficultyLabel: "Dificultad",
    difficulties: [
      { id: "600", label: "Fácil · 600 HP" },
      { id: "900", label: "Normal · 900 HP" },
      { id: "1200", label: "Difícil · 1200 HP" },
    ],
    defaultDifficulty: "900",
    ctor: SmiteMode,
  },
  macro: {
    name: "Visión al mapa",
    shortName: "Visión al mapa",
    eyebrow: "FARMEO Y MINIMAPA · 60 SEGUNDOS",
    desc: "Farméa cada súbdito con el último golpe mientras vigilás el minimapa táctico para pingear al jungla enemigo al instante.",
    controls: (kb) => [
      { key: kb.attackMove.toUpperCase(), label: "Último golpe" },
      { key: "Clic der.", label: "Moverse / Farmear" },
      { key: "1–4 / Clic izq.", label: "Ping en el minimapa" },
    ],
    tips: [
      "Pegale al súbdito cuando su vida baje de la línea blanca para llevarte el oro completo.",
      "El jungla enemigo aparece solo 1.5 segundos en Río Top, Arbusto Mid, Río Bot o Jungla propia.",
      "Presioná 1–4 o hacé clic en esa zona del minimapa para alertar el gank sin perder súbditos.",
    ],
    difficultyLabel: "Dificultad",
    difficulties: [
      { id: "oro", label: "Fácil (Oro)" },
      { id: "diamante", label: "Difícil (Diamante)" },
      { id: "challenger", label: "Retador" },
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

    // Rectángulo cacheado para lectura de mouse con 0 overhead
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
      briefingControls: document.getElementById("briefingControls"),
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
    this._renderBriefing();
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
      if (!res.ok) throw new Error(`Error del servidor (${res.status})`);
      this.assets = await res.json();
      this.dom.patchBadge.textContent = `Parche ${this.assets.version}`;
      this._preloadAllImages(this.assets);
      this._renderChampionSelector();
    } catch (err) {
      console.error("Error al cargar los activos de Data Dragon:", err);
      this.dom.patchBadge.textContent = "Sin conexión";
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
    this.dom.briefingControls.innerHTML = cfg
      .controls(this.keybinds)
      .map(
        (c) => `
          <span class="control-badge">
            <kbd>${this._escapeHtml(c.key)}</kbd>
            <span>${this._escapeHtml(c.label)}</span>
          </span>
        `
      )
      .join("");
    this.dom.briefingTips.innerHTML = cfg.tips.map((t) => `<li>${t}</li>`).join("");
    this.dom.leaderboardModeName.textContent = cfg.shortName;
  }

  _renderKeyHints() {
    const kb = this.keybinds;
    const chips = [];
    if (this.currentModeId === "kiting") {
      chips.push(`<span class="key-chip"><kbd>Clic der.</kbd>Mover</span>`);
      chips.push(`<span class="key-chip"><kbd>${kb.attackMove.toUpperCase()}</kbd>Atacar</span>`);
    } else if (this.currentModeId === "dodge") {
      chips.push(`<span class="key-chip"><kbd>Clic der.</kbd>Esquivar</span>`);
    } else if (this.currentModeId === "smite") {
      chips.push(`<span class="key-chip"><kbd>${kb.smite.toUpperCase()} / F</kbd>Smitear</span>`);
      chips.push(`<span class="key-chip"><kbd>Clic izq.</kbd>Smite directo</span>`);
    } else if (this.currentModeId === "macro") {
      chips.push(`<span class="key-chip"><kbd>Clic der.</kbd>Mover</span>`);
      chips.push(`<span class="key-chip"><kbd>${kb.attackMove.toUpperCase()}</kbd>Farmear</span>`);
      chips.push(`<span class="key-chip"><kbd>1–4</kbd>Ping mapa</span>`);
    }
    this.dom.toolbarKeyHints.innerHTML = chips.join("");
  }

  _bindEvents() {
    const refreshRect = () => this._updateCanvasRect();
    window.addEventListener("resize", refreshRect, { passive: true });
    window.addEventListener("scroll", refreshRect, { passive: true });
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(refreshRect);
      ro.observe(this.canvas);
    }

    this.dom.playerNameInput.addEventListener("input", (e) => {
      this.playerName = e.target.value.trim() || "Invocador";
      localStorage.setItem("lol_arena_player", this.playerName);
    });
    this.dom.playerNameInput.addEventListener("blur", () => {
      this.refreshLeaderboard();
    });

    this.dom.modeTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".mode-tab");
      if (!btn) return;
      const mode = btn.dataset.mode;
      if (!mode || mode === this.currentModeId) return;
      this.selectMode(mode);
    });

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

    document.querySelectorAll(".lb-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".lb-tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.lbTab = btn.dataset.lbTab;
        this._renderLeaderboard();
      });
    });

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

    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      return false;
    });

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
    this.dom.sessionStatusText.textContent = "Listo para jugar";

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
    this.dom.sessionStatusText.textContent = "Partida finalizada";

    const cfg = MODE_CONFIG[this.currentModeId];
    const score = Math.max(0, Math.round(result.score || 0));

    this.dom.summaryModeLabel.textContent = `${cfg.shortName.toUpperCase()} · ${String(result.difficultyLabel || this.difficultyByMode[this.currentModeId]).toUpperCase()}`;
    this.dom.summaryHeadline.textContent = result.headline || "Resumen de rendimiento";
    this.dom.summaryGrade.textContent = result.grade || "A";
    this.dom.summaryScore.textContent = score.toLocaleString("es-AR");

    this.dom.summaryMetricsGrid.innerHTML = (result.displayMetrics || [])
      .map(
        (m) => `
          <div class="metric-card">
            <span class="metric-label">${this._escapeHtml(m.label)}</span>
            <span class="metric-value">${this._escapeHtml(m.value)}</span>
          </div>
        `
      )
      .join("");

    this.dom.summaryPbValue.textContent = "...";
    this.dom.summaryPbDelta.textContent = "";
    this.dom.summarySaveStatus.textContent = "Guardando puntaje en el Ranking...";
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
      if (!response.ok) throw new Error(`Error del servidor (${response.status})`);
      const saved = await response.json();

      const pb = Math.round(saved.personal_best ?? score);
      this.dom.summaryPbValue.textContent = pb.toLocaleString("es-AR");

      if (saved.is_new_record) {
        const prev = saved.previous_best !== null ? Math.round(saved.previous_best) : null;
        this.dom.summaryPbDelta.className = "pb-delta";
        this.dom.summaryPbDelta.textContent =
          prev !== null
            ? `★ ¡NUEVO RÉCORD! (+${(score - prev).toLocaleString("es-AR")})`
            : "★ ¡PRIMER RÉCORD REGISTRADO!";
        soundEngine.playSessionEnd(true);
      } else {
        const diff = pb - score;
        this.dom.summaryPbDelta.className = "pb-delta below";
        this.dom.summaryPbDelta.textContent = `A ${diff.toLocaleString("es-AR")} pts de tu Récord`;
        soundEngine.playSessionEnd(false);
      }

      this.dom.summarySaveStatus.textContent = `✓ Puntaje guardado en el Ranking (#${saved.id})`;
      await this.refreshLeaderboard();
    } catch (err) {
      console.error("No se pudo guardar el puntaje:", err);
      this.dom.summarySaveStatus.textContent = "⚠ No se pudo guardar el puntaje en el servidor.";
      soundEngine.playSessionEnd(false);
    }
  }

  async refreshLeaderboard() {
    try {
      const playerQuery = encodeURIComponent(this.playerName || "Invocador");
      const res = await fetch(`/api/leaderboard/${this.currentModeId}?player_name=${playerQuery}`);
      if (!res.ok) throw new Error(`Error del servidor (${res.status})`);
      this.latestLeaderboard = await res.json();
      this._renderLeaderboard();
    } catch (err) {
      console.error("Error al cargar el Ranking:", err);
      this.dom.leaderboardList.innerHTML = `<div class="lb-empty">Sin conexión con el servidor.</div>`;
    }
  }

  _formatDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const datePart = d.toLocaleDateString("es-AR", { day: "2-digit", month: "short" });
    const timePart = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    return `${datePart} · ${timePart}`;
  }

  _renderLeaderboard() {
    const data = this.latestLeaderboard;
    if (!data) return;

    const pb = data.personal_best;
    this.dom.sidebarPbChip.textContent = pb
      ? `Récord: ${Math.round(pb.score).toLocaleString("es-AR")}`
      : "Récord: —";

    const rows = this.lbTab === "top10" ? data.top10 || [] : data.recent || [];
    if (!rows.length) {
      this.dom.leaderboardList.innerHTML = `
        <div class="lb-empty">
          Todavía no hay partidas en este modo.<br />¡Jugá la primera y marcá el Récord!
        </div>
      `;
      return;
    }

    this.dom.leaderboardList.innerHTML = rows
      .map((row, idx) => {
        const rankLabel = this.lbTab === "top10" ? `#${idx + 1}` : "•";
        const rankClass = this.lbTab === "top10" && idx === 0 ? "rank-1" : "";
        const dateStr = this._formatDate(row.created_at);
        return `
          <div class="lb-row ${rankClass}">
            <div class="lb-rank">${rankLabel}</div>
            <div>
              <div class="lb-player">${this._escapeHtml(row.player_name)}</div>
              <div class="lb-meta">${this._escapeHtml(row.difficulty)}${dateStr ? ` · ${dateStr}` : ""}</div>
            </div>
            <div class="lb-score">${Math.round(row.score).toLocaleString("es-AR")}</div>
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
