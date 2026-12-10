/**
 * Controlador principal — Arena de Entrenamiento LoL.
 * Flujo en 5 pasos:
 *   1. Portada inicial (con soporte de enlaces de desafío ?reto=1&modo=...&rival=...&puntaje=...)
 *   2. Nombre de Invocador (persistido en localStorage)
 *   3. Menú Principal de Modos (5 modos con ilustraciones SVG Hextech)
 *   4. Partida (briefing 100% en español + Canvas 60+ FPS sin lag + Modo de Prueba en vivo)
 *   5. Fin de Partida (Resumen + Ranking actualizado + Desafiar a un amigo)
 */

import { soundEngine } from "/sound.js?v=4";
import { EffectsManager, drawArenaFloor } from "/hud.js?v=4";
import { KitingMode } from "/modes/kiting.js?v=4";
import { DodgeMode } from "/modes/dodge.js?v=4";
import { SmiteMode } from "/modes/smite.js?v=4";
import { MacroMode } from "/modes/macro.js?v=4";
import { PracticeMode } from "/modes/practice.js?v=4";

const DEFAULT_KEYBINDS = {
  attackMove: "a",
  smite: "d",
  quickAttackMove: true,
};

const COMPETITIVE_MODES = ["kiting", "dodge", "smite", "macro"];

const MODE_CONFIG = {
  kiting: {
    name: "Kittear",
    shortName: "Kittear",
    briefingTitle: "Arena de Kitteo",
    eyebrow: "MECÁNICAS DE TIRADOR · 45 SEGUNDOS",
    desc: "Mantén distancia contra un luchador cuerpo a cuerpo mientras maximizas tu daño cancelando la animación de ataque apenas sale el proyectil.",
    controls: (kb) => [
      { key: kb.attackMove.toUpperCase(), label: `Ataque con movimiento (${kb.attackMove.toUpperCase()})` },
      { key: "Clic der.", label: "Moverse / Atacar a Darius" },
    ],
    tips: [
      "Haz clic derecho en el suelo para cancelar animación de retroceso y alejarte apenas sale el proyectil.",
      "Usa Ataque con movimiento (A) para disparar sin caminar por error hacia el enemigo.",
      "Observa la barra de animación de ataque (20%): si te mueves antes de que se llene, cancelas el ataque y sumas un Fallo.",
    ],
    difficultyLabel: "Dificultad",
    difficulties: [
      { id: "early", label: "Fácil (1.15 VA)", as: 1.15 },
      { id: "mid", label: "Normal (1.75 VA)", as: 1.75 },
      { id: "late", label: "Difícil (2.40 VA)", as: 2.4 },
    ],
    defaultDifficulty: "mid",
    ctor: KitingMode,
  },
  dodge: {
    name: "Dodgear",
    shortName: "Dodgear",
    briefingTitle: "Esquiva de Skillshots",
    eyebrow: "REFLEJOS EN EL CARRIL CENTRAL · 60 SEGUNDOS",
    desc: "Sobrevive en el río del carril central esquivando tiros de habilidad telegrafiados. La dificultad sube segundo a segundo hasta volverse extrema entre los 30 y 40 segundos.",
    controls: () => [{ key: "Clic der.", label: "Moverse y esquivar" }],
    tips: [
      "Muévete en perpendicular a las líneas de aviso para salir rápido del área de impacto.",
      "Esquiva disparos de Ezreal, ganchos de Blitzcrank/Thresh, rayos de Lux y patrones cruzados.",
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
    briefingTitle: "Duelo de Smite",
    eyebrow: "DUELO DE OBJETIVOS · 5 RONDAS",
    desc: "Asegura Barón Nashor y Dragón Anciano bajo ráfagas de daño impredecibles antes de que el jungla rival los robe.",
    controls: (kb) => [
      { key: `${kb.smite.toUpperCase()} / F`, label: "Lanzar Smite" },
      { key: "Clic izq.", label: "Smite directo sobre el objetivo" },
    ],
    tips: [
      "Sigue la marca dorada en la barra gigante superior con los valores actuales de LoL (600 / 1000 / 1400).",
      "Lee las ráfagas de habilidades: si lanzas Smite antes de tiempo, el jungla rival asegura el objetivo.",
      "Cuanto más rápido reacciones al cruzar el umbral letal, mayor será tu Puntaje.",
    ],
    difficultyLabel: "Nivel de Smite",
    difficulties: [
      { id: "600", label: "600 · Base" },
      { id: "1000", label: "1000 · Mejorado" },
      { id: "1400", label: "1400 · Completo" },
    ],
    defaultDifficulty: "1000",
    ctor: SmiteMode,
  },
  macro: {
    name: "Visión al mapa",
    shortName: "Visión al mapa",
    briefingTitle: "Farmeo y Visión al Mapa",
    eyebrow: "ÚLTIMO GOLPE Y MINIMAPA · 60 SEGUNDOS",
    desc: "Farmea cada súbdito con el último golpe mientras vigilas el minimapa táctico para lanzar la Alerta de peligro cuando asome el jungla rival.",
    controls: (kb) => [
      { key: kb.attackMove.toUpperCase(), label: `Ataque con movimiento (${kb.attackMove.toUpperCase()})` },
      { key: "Clic der.", label: "Moverse / Último golpe" },
      { key: "1–4 / Clic izq.", label: "Alerta de peligro en minimapa" },
    ],
    tips: [
      "Golpea al súbdito cuando su vida baje de la línea blanca para llevarte el oro completo.",
      "El jungla enemigo aparece solo 1.5 segundos en Río Top, Arbusto Mid, Río Bot o Jungla propia.",
      "Presiona 1–4 o haz clic en esa zona del minimapa para lanzar la Alerta de peligro sin perder súbditos.",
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
  practice: {
    name: "Modo de Prueba",
    shortName: "Modo de Prueba",
    briefingTitle: "Modo de Prueba: Combos + Smite",
    eyebrow: "PRÁCTICA LIBRE SIN DERROTA",
    desc: "Practica el timing exacto de combinar habilidades de alto daño (Nunu Q, Kalista E, Xayah E, Lee Sin Q2 o Cho'Gath R) con Smite de 600, 1000 o 1400 sobre Barón, Dragón Anciano o Heraldo.",
    controls: (kb) => [
      { key: "Q / E / R", label: "Habilidad del campeón elegido" },
      { key: `${kb.smite.toUpperCase()} / F`, label: "Lanzar Smite" },
      { key: "A / Clic", label: "Acumular lanzas o plumas" },
    ],
    tips: [
      "Cambia de objetivo, nivel de Smite o campeón en vivo desde la barra superior en cualquier momento.",
      "La marca dorada indica el daño de Smite y la marca cian muestra el umbral combinado Habilidad + Smite.",
      "No hay derrota: si el objetivo sobrevive o muere, puedes reiniciarlo al instante para repetir el combo.",
    ],
    difficultyLabel: "",
    difficulties: [],
    defaultDifficulty: "practice",
    ctor: PracticeMode,
    isPractice: true,
  },
};

class ArenaApp {
  constructor() {
    this.canvas = document.getElementById("arenaCanvas");
    this.ctx = this.canvas.getContext("2d", { alpha: false });

    this.assets = null;
    this.images = new Map();
    this.effects = new EffectsManager();

    this.currentScreen = "cover"; // 'cover' | 'name' | 'menu' | 'arena'
    this.currentModeId = "kiting";
    this.difficultyByMode = {
      kiting: "mid",
      dodge: "soloq",
      smite: "1000",
      macro: "diamante",
      practice: "practice",
    };

    this.practiceConfig = {
      objective: "baron",
      smiteDamage: 1000,
      champion: "nunu",
      drainEnabled: true,
    };

    this.selectedChampionId = localStorage.getItem("lol_arena_champ") || "Jinx";
    this.playerName = localStorage.getItem("lol_arena_player") || "";
    this.keybinds = this._loadKeybinds();

    this.challenge = this._parseChallengeFromUrl();
    this.lastSessionScore = 0;

    this.activeSession = null;
    this.isRunning = false;
    this.rafId = null;
    this.lastFrameTime = 0;

    // Rectángulo cacheado para lectura de mouse sin lag
    this.canvasRect = { left: 0, top: 0, scaleX: 1, scaleY: 1 };
    this.mouse = { x: this.canvas.width / 2, y: this.canvas.height / 2, inside: false };
    this.cursorState = "default";

    this.lbTab = "top10";
    this.latestLeaderboard = null;
    this.modalRankMode = "kiting";
    this.listeningBindKey = null;
    this.toastTimer = null;

    this._cacheDom();
    this._updateCanvasRect();
    this._bindEvents();
    this._initAudioUi();
    this._applyChallengeBanners();
    this._syncPlayerHeader();
    this.showScreen("cover");

    this.bootstrap();
  }

  _parseChallengeFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reto") !== "1") return null;
    const rawMode = (params.get("modo") || "").toLowerCase();
    if (!COMPETITIVE_MODES.includes(rawMode)) return null;
    const rival = (params.get("rival") || "Un amigo").trim().slice(0, 32) || "Un amigo";
    const puntaje = Math.max(0, Math.round(Number(params.get("puntaje") || 0)));
    return { mode: rawMode, rival, score: puntaje };
  }

  _cacheDom() {
    this.dom = {
      brandHomeBtn: document.getElementById("brandHomeBtn"),
      patchBadge: document.getElementById("patchBadge"),
      headerPlayerPill: document.getElementById("headerPlayerPill"),
      headerPlayerName: document.getElementById("headerPlayerName"),
      muteBtn: document.getElementById("muteBtn"),
      muteIcon: document.getElementById("muteIcon"),
      volumeSlider: document.getElementById("volumeSlider"),
      openKeybindsBtn: document.getElementById("openKeybindsBtn"),

      screenCover: document.getElementById("screenCover"),
      coverChallengeBanner: document.getElementById("coverChallengeBanner"),
      coverPlayBtn: document.getElementById("coverPlayBtn"),
      coverRankingBtn: document.getElementById("coverRankingBtn"),

      screenName: document.getElementById("screenName"),
      nameChallengeBanner: document.getElementById("nameChallengeBanner"),
      summonerForm: document.getElementById("summonerForm"),
      summonerNameStepInput: document.getElementById("summonerNameStepInput"),
      nameBackBtn: document.getElementById("nameBackBtn"),

      screenMenu: document.getElementById("screenMenu"),
      menuRankingBtn: document.getElementById("menuRankingBtn"),
      modeCardsGrid: document.getElementById("modeCardsGrid"),

      screenArena: document.getElementById("screenArena"),
      backToMenuBtn: document.getElementById("backToMenuBtn"),
      activeModeBadge: document.getElementById("activeModeBadge"),
      activeChallengePill: document.getElementById("activeChallengePill"),
      competitiveConfigBar: document.getElementById("competitiveConfigBar"),
      practiceConfigBar: document.getElementById("practiceConfigBar"),
      practiceObjectiveSelect: document.getElementById("practiceObjectiveSelect"),
      practiceSmiteSelect: document.getElementById("practiceSmiteSelect"),
      practiceChampSelect: document.getElementById("practiceChampSelect"),
      practiceDrainToggleBtn: document.getElementById("practiceDrainToggleBtn"),
      practiceResetBossBtn: document.getElementById("practiceResetBossBtn"),
      arenaLayoutGrid: document.getElementById("arenaLayoutGrid"),
      leaderboardSidebar: document.getElementById("leaderboardSidebar"),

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
      summaryPlayerName: document.getElementById("summaryPlayerName"),
      summaryGrade: document.getElementById("summaryGrade"),
      summaryChallengeResult: document.getElementById("summaryChallengeResult"),
      summaryScore: document.getElementById("summaryScore"),
      summaryPbValue: document.getElementById("summaryPbValue"),
      summaryPbDelta: document.getElementById("summaryPbDelta"),
      summaryMetricsGrid: document.getElementById("summaryMetricsGrid"),
      summaryRankingMode: document.getElementById("summaryRankingMode"),
      summarySaveStatus: document.getElementById("summarySaveStatus"),
      summaryRankingList: document.getElementById("summaryRankingList"),
      challengeFriendBtn: document.getElementById("challengeFriendBtn"),
      playAgainBtn: document.getElementById("playAgainBtn"),
      summaryBackMenuBtn: document.getElementById("summaryBackMenuBtn"),

      leaderboardModeName: document.getElementById("leaderboardModeName"),
      sidebarPbChip: document.getElementById("sidebarPbChip"),
      leaderboardList: document.getElementById("leaderboardList"),

      rankingModal: document.getElementById("rankingModal"),
      closeRankingModalBtn: document.getElementById("closeRankingModalBtn"),
      rankingModalSubtitle: document.getElementById("rankingModalSubtitle"),
      modalPbChip: document.getElementById("modalPbChip"),
      rankingModeTabs: document.getElementById("rankingModeTabs"),
      rankingModalList: document.getElementById("rankingModalList"),

      keybindsModal: document.getElementById("keybindsModal"),
      closeKeybindsBtn: document.getElementById("closeKeybindsBtn"),
      saveKeybindsBtn: document.getElementById("saveKeybindsBtn"),
      resetKeybindsBtn: document.getElementById("resetKeybindsBtn"),
      quickAttackMoveToggle: document.getElementById("quickAttackMoveToggle"),

      toastBanner: document.getElementById("toastBanner"),
    };

    this.dom.summonerNameStepInput.value = this.playerName || "";
  }

  _setVisible(el, visible) {
    if (!el) return;
    el.classList.toggle("hidden", !visible);
    el.hidden = !visible;
  }

  _applyChallengeBanners() {
    if (!this.challenge) return;
    const modeName = MODE_CONFIG[this.challenge.mode]?.shortName || this.challenge.mode;
    const msg = `⚔ ¡${this.challenge.rival} te desafió en ${modeName} a superar ${this.challenge.score.toLocaleString("es-AR")} pts!`;
    this.dom.coverChallengeBanner.textContent = msg;
    this._setVisible(this.dom.coverChallengeBanner, true);
    this.dom.nameChallengeBanner.textContent = msg;
    this._setVisible(this.dom.nameChallengeBanner, true);
  }

  _syncPlayerHeader() {
    if (this.playerName) {
      this.dom.headerPlayerName.textContent = this.playerName;
      this._setVisible(this.dom.headerPlayerPill, true);
    } else {
      this._setVisible(this.dom.headerPlayerPill, false);
    }
  }

  showScreen(name) {
    if (name !== "arena" && this.isRunning) {
      this.stopCurrentMode(false);
    }
    this.currentScreen = name;
    this._setVisible(this.dom.screenCover, name === "cover");
    this._setVisible(this.dom.screenName, name === "name");
    this._setVisible(this.dom.screenMenu, name === "menu");
    this._setVisible(this.dom.screenArena, name === "arena");

    if (name === "name") {
      this.dom.summonerNameStepInput.value = this.playerName || "";
      setTimeout(() => this.dom.summonerNameStepInput.focus(), 20);
    } else if (name === "arena") {
      requestAnimationFrame(() => {
        this._updateCanvasRect();
        this._startIdleRender();
      });
    }
  }

  showToast(message) {
    this.dom.toastBanner.textContent = message;
    this._setVisible(this.dom.toastBanner, true);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this._setVisible(this.dom.toastBanner, false);
    }, 2600);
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
    if (cfg.isPractice) return;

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
    this.dom.activeModeBadge.textContent = cfg.shortName;
    this.dom.briefingEyebrow.textContent = cfg.eyebrow;
    this.dom.briefingTitle.textContent = cfg.briefingTitle;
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

    if (!cfg.isPractice) {
      this.dom.leaderboardModeName.textContent = cfg.shortName;
    }

    if (this.challenge && this.challenge.mode === this.currentModeId) {
      this.dom.activeChallengePill.textContent = `⚔ Desafío de ${this.challenge.rival}: superar ${this.challenge.score.toLocaleString("es-AR")} pts`;
      this._setVisible(this.dom.activeChallengePill, true);
    } else {
      this._setVisible(this.dom.activeChallengePill, false);
    }
  }

  _renderKeyHints() {
    const kb = this.keybinds;
    const chips = [];
    if (this.currentModeId === "kiting") {
      chips.push(`<span class="key-chip"><kbd>Clic der.</kbd>Mover</span>`);
      chips.push(`<span class="key-chip"><kbd>${kb.attackMove.toUpperCase()}</kbd>Ataque</span>`);
    } else if (this.currentModeId === "dodge") {
      chips.push(`<span class="key-chip"><kbd>Clic der.</kbd>Esquivar</span>`);
    } else if (this.currentModeId === "smite") {
      chips.push(`<span class="key-chip"><kbd>${kb.smite.toUpperCase()} / F</kbd>Smitear</span>`);
      chips.push(`<span class="key-chip"><kbd>Clic izq.</kbd>Smite directo</span>`);
    } else if (this.currentModeId === "macro") {
      chips.push(`<span class="key-chip"><kbd>Clic der.</kbd>Mover</span>`);
      chips.push(`<span class="key-chip"><kbd>${kb.attackMove.toUpperCase()}</kbd>Último golpe</span>`);
      chips.push(`<span class="key-chip"><kbd>1–4</kbd>Alerta mapa</span>`);
    } else if (this.currentModeId === "practice") {
      chips.push(`<span class="key-chip"><kbd>Q/E/R</kbd>Habilidad</span>`);
      chips.push(`<span class="key-chip"><kbd>${kb.smite.toUpperCase()} / F</kbd>Smite</span>`);
      chips.push(`<span class="key-chip"><kbd>A / Clic</kbd>Acumular</span>`);
    }
    this.dom.toolbarKeyHints.innerHTML = chips.join("");
  }

  openMode(modeId) {
    if (!MODE_CONFIG[modeId]) return;
    if (this.isRunning) {
      this.stopCurrentMode(false);
    }
    this.currentModeId = modeId;
    const cfg = MODE_CONFIG[modeId];
    const isPractice = Boolean(cfg.isPractice);

    this._setVisible(this.dom.competitiveConfigBar, !isPractice);
    this._setVisible(this.dom.practiceConfigBar, isPractice);
    this._setVisible(this.dom.leaderboardSidebar, !isPractice);
    this.dom.arenaLayoutGrid.classList.toggle("full-width", isPractice);

    this._renderDifficultySelector();
    this._renderBriefing();
    this._renderKeyHints();
    this._setVisible(this.dom.summaryOverlay, false);
    this._setVisible(this.dom.briefingOverlay, true);

    this.showScreen("arena");
    if (!isPractice) {
      this.refreshLeaderboard();
    }
  }

  _bindEvents() {
    const refreshRect = () => this._updateCanvasRect();
    window.addEventListener("resize", refreshRect, { passive: true });
    window.addEventListener("scroll", refreshRect, { passive: true });
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(refreshRect);
      ro.observe(this.canvas);
    }

    // Navegación del flujo en 5 pasos
    this.dom.brandHomeBtn.addEventListener("click", () => {
      if (this.playerName) {
        this.showScreen("menu");
      } else {
        this.showScreen("cover");
      }
    });

    this.dom.coverPlayBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.showScreen("name");
    });

    this.dom.coverRankingBtn.addEventListener("click", () => {
      this.openRankingModal(this.challenge?.mode || "kiting");
    });

    this.dom.menuRankingBtn.addEventListener("click", () => {
      this.openRankingModal(this.currentModeId === "practice" ? "kiting" : this.currentModeId);
    });

    this.dom.headerPlayerPill.addEventListener("click", () => {
      this.showScreen("name");
    });

    this.dom.nameBackBtn.addEventListener("click", () => {
      this.showScreen("cover");
    });

    this.dom.summonerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      soundEngine.unlock();
      const entered = this.dom.summonerNameStepInput.value.trim().slice(0, 24) || "Invocador";
      this.playerName = entered;
      localStorage.setItem("lol_arena_player", entered);
      this._syncPlayerHeader();

      if (this.challenge && COMPETITIVE_MODES.includes(this.challenge.mode)) {
        this.openMode(this.challenge.mode);
      } else {
        this.showScreen("menu");
      }
    });

    // Selección de tarjeta en el Paso 3 (Menú de Modos)
    this.dom.modeCardsGrid.addEventListener("click", (e) => {
      const card = e.target.closest(".mode-card");
      if (!card) return;
      const mode = card.dataset.mode;
      if (mode) {
        soundEngine.unlock();
        this.openMode(mode);
      }
    });

    this.dom.backToMenuBtn.addEventListener("click", () => {
      this.showScreen("menu");
    });

    // Controles en vivo del Modo de Prueba
    this.dom.practiceObjectiveSelect.addEventListener("change", (e) => {
      this.practiceConfig.objective = e.target.value;
      if (this.isRunning && this.activeSession?.setConfig) {
        this.activeSession.setConfig({ objective: e.target.value });
      }
    });
    this.dom.practiceSmiteSelect.addEventListener("change", (e) => {
      this.practiceConfig.smiteDamage = Number(e.target.value);
      if (this.isRunning && this.activeSession?.setConfig) {
        this.activeSession.setConfig({ smiteDamage: Number(e.target.value) });
      }
    });
    this.dom.practiceChampSelect.addEventListener("change", (e) => {
      this.practiceConfig.champion = e.target.value;
      if (this.isRunning && this.activeSession?.setConfig) {
        this.activeSession.setConfig({ champion: e.target.value });
      }
    });
    this.dom.practiceDrainToggleBtn.addEventListener("click", () => {
      this.practiceConfig.drainEnabled = !this.practiceConfig.drainEnabled;
      this.dom.practiceDrainToggleBtn.textContent = this.practiceConfig.drainEnabled
        ? "⏸ Pausar daño"
        : "▶ Reanudar daño";
      if (this.isRunning && this.activeSession?.setConfig) {
        this.activeSession.setConfig({ drainEnabled: this.practiceConfig.drainEnabled });
      }
    });
    this.dom.practiceResetBossBtn.addEventListener("click", () => {
      if (this.isRunning && this.activeSession?.resetObjective) {
        this.activeSession.resetObjective();
      }
    });

    // Botones de sesión en Arena
    this.dom.startSessionBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.startCurrentMode();
    });
    this.dom.playAgainBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.startCurrentMode();
    });
    this.dom.summaryBackMenuBtn.addEventListener("click", () => {
      this.showScreen("menu");
    });
    this.dom.restartBtn.addEventListener("click", () => {
      soundEngine.unlock();
      this.startCurrentMode();
    });
    this.dom.stopBtn.addEventListener("click", () => {
      this.stopCurrentMode(false);
    });

    // Desafiar a un amigo (copiar link al portapapeles)
    this.dom.challengeFriendBtn.addEventListener("click", () => {
      this._copyChallengeLink();
    });

    // Pestañas del Ranking lateral
    document.querySelectorAll(".lb-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".lb-tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.lbTab = btn.dataset.lbTab;
        this._renderLeaderboard();
      });
    });

    // Modal de Ranking Global
    this.dom.closeRankingModalBtn.addEventListener("click", () => {
      this._setVisible(this.dom.rankingModal, false);
    });
    this.dom.rankingModeTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rank-mode]");
      if (!btn) return;
      this.openRankingModal(btn.dataset.rankMode);
    });

    // Modal de Ajustes y Controles
    this.dom.openKeybindsBtn.addEventListener("click", () => {
      this._syncKeybindModalUi();
      this._setVisible(this.dom.keybindsModal, true);
    });
    const closeModal = () => {
      this.listeningBindKey = null;
      this._syncKeybindModalUi();
      this._setVisible(this.dom.keybindsModal, false);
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

    // Eventos del Canvas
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

      if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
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

  async _copyChallengeLink() {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const params = new URLSearchParams({
      reto: "1",
      modo: this.currentModeId,
      rival: this.playerName || "Invocador",
      puntaje: String(this.lastSessionScore),
    });
    const url = `${baseUrl}?${params.toString()}`;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      this.showToast("Enlace de desafío copiado");
    } catch {
      this.showToast("Enlace de desafío copiado");
    }
  }

  async openRankingModal(modeId) {
    this.modalRankMode = COMPETITIVE_MODES.includes(modeId) ? modeId : "kiting";
    const cfg = MODE_CONFIG[this.modalRankMode];
    this.dom.rankingModalSubtitle.textContent = cfg.shortName;
    this._setVisible(this.dom.rankingModal, true);

    this.dom.rankingModeTabs.querySelectorAll("[data-rank-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.rankMode === this.modalRankMode);
    });

    this.dom.rankingModalList.innerHTML = `<div class="lb-empty">Cargando Ranking...</div>`;
    try {
      const playerQuery = encodeURIComponent(this.playerName || "Invocador");
      const res = await fetch(`/api/leaderboard/${this.modalRankMode}?player_name=${playerQuery}`);
      if (!res.ok) throw new Error("Error");
      const data = await res.json();
      const pb = data.personal_best;
      this.dom.modalPbChip.textContent = pb
        ? `Récord: ${Math.round(pb.score).toLocaleString("es-AR")}`
        : "Récord: —";

      this.dom.rankingModalList.innerHTML = this._buildRankingRowsHtml(data.top10 || [], true);
    } catch {
      this.dom.rankingModalList.innerHTML = `<div class="lb-empty">Sin conexión con el servidor.</div>`;
    }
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

  _buildModeContext() {
    const champ = this.getSelectedChampion();
    return {
      canvas: this.canvas,
      width: this.canvas.width,
      height: this.canvas.height,
      difficulty: this.difficultyByMode[this.currentModeId],
      practiceConfig: { ...this.practiceConfig },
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

    this._setVisible(this.dom.briefingOverlay, false);
    this._setVisible(this.dom.summaryOverlay, false);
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
      this._setVisible(this.dom.summaryOverlay, false);
      this._setVisible(this.dom.briefingOverlay, true);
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
    this.lastSessionScore = score;
    const playerName = this.playerName || "Invocador";

    this.dom.summaryModeLabel.textContent = `${cfg.shortName.toUpperCase()} · ${String(result.difficultyLabel || this.difficultyByMode[this.currentModeId]).toUpperCase()}`;
    this.dom.summaryHeadline.textContent = result.headline || "Resumen de rendimiento";
    this.dom.summaryPlayerName.textContent = playerName;
    this.dom.summaryGrade.textContent = result.grade || "A";
    this.dom.summaryScore.textContent = score.toLocaleString("es-AR");
    this.dom.summaryRankingMode.textContent = cfg.shortName;

    // Resultado contra el desafío si llegó por link de reto
    if (this.challenge && this.challenge.mode === this.currentModeId) {
      this._setVisible(this.dom.summaryChallengeResult, true);
      this.dom.summaryChallengeResult.classList.remove("won", "lost");
      if (score > this.challenge.score) {
        this.dom.summaryChallengeResult.classList.add("won");
        this.dom.summaryChallengeResult.textContent = `🏆 ¡Superaste el desafío de ${this.challenge.rival} (${this.challenge.score.toLocaleString("es-AR")} pts)!`;
      } else {
        const diff = this.challenge.score - score + 1;
        this.dom.summaryChallengeResult.classList.add("lost");
        this.dom.summaryChallengeResult.textContent = `Te faltaron ${diff.toLocaleString("es-AR")} pts para superar a ${this.challenge.rival}.`;
      }
    } else {
      this._setVisible(this.dom.summaryChallengeResult, false);
    }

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
    this.dom.summarySaveStatus.textContent = "Guardando puntaje...";
    this.dom.summaryRankingList.innerHTML = `<div class="lb-empty">Actualizando Ranking...</div>`;
    this._setVisible(this.dom.summaryOverlay, true);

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
            : "★ ¡PRIMER RÉCORD!";
        soundEngine.playSessionEnd(true);
      } else {
        const diff = pb - score;
        this.dom.summaryPbDelta.className = "pb-delta below";
        this.dom.summaryPbDelta.textContent = `A ${diff.toLocaleString("es-AR")} pts de tu Récord`;
        soundEngine.playSessionEnd(false);
      }

      this.dom.summarySaveStatus.textContent = `✓ Guardado (#${saved.id})`;
      await this.refreshLeaderboard();
      this.dom.summaryRankingList.innerHTML = this._buildRankingRowsHtml(
        (this.latestLeaderboard?.top10 || []).slice(0, 6),
        true
      );
    } catch (err) {
      console.error("No se pudo guardar el puntaje:", err);
      this.dom.summarySaveStatus.textContent = "⚠ Sin conexión al guardar";
      this.dom.summaryRankingList.innerHTML = `<div class="lb-empty">No se pudo actualizar el Ranking.</div>`;
      soundEngine.playSessionEnd(false);
    }
  }

  async refreshLeaderboard() {
    if (!COMPETITIVE_MODES.includes(this.currentModeId)) return;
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

  _buildRankingRowsHtml(rows, isTop) {
    if (!rows.length) {
      return `
        <div class="lb-empty">
          Todavía no hay partidas en este modo.<br />¡Juega la primera y marca el Récord!
        </div>
      `;
    }
    const meLower = (this.playerName || "").toLowerCase();
    return rows
      .map((row, idx) => {
        const rankLabel = isTop ? `#${idx + 1}` : "•";
        const rankClass = isTop && idx === 0 ? "rank-1" : "";
        const meClass = meLower && String(row.player_name).toLowerCase() === meLower ? "is-me" : "";
        const dateStr = this._formatDate(row.created_at);
        return `
          <div class="lb-row ${rankClass} ${meClass}">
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

  _renderLeaderboard() {
    const data = this.latestLeaderboard;
    if (!data) return;

    const pb = data.personal_best;
    this.dom.sidebarPbChip.textContent = pb
      ? `Récord: ${Math.round(pb.score).toLocaleString("es-AR")}`
      : "Récord: —";

    const isTop = this.lbTab === "top10";
    const rows = isTop ? data.top10 || [] : data.recent || [];
    this.dom.leaderboardList.innerHTML = this._buildRankingRowsHtml(rows, isTop);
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
