/**
 * Modo 5: Modo de Prueba (Práctica de Combos + Smite)
 * Practica sin presión de derrota: combina habilidades de ejecución
 * (Nunu Q, Kalista E, Xayah E, Lee Sin Q2, Cho'Gath R) con Smite (600 / 1000 / 1400)
 * sobre Barón Nashor, Dragón Anciano o Heraldo de la Grieta.
 */

import {
  COLORS,
  drawArenaFloor,
  drawBottomHud,
  drawChampionUnit,
} from "/hud.js?v=4";

export const PRACTICE_OBJECTIVES = {
  baron: {
    id: "baron",
    name: "BARÓN NASHOR",
    short: "BARÓN",
    maxHp: 5600,
    dpsBase: 460,
    accent: "#9B59B6",
    inner: "#C792F5",
  },
  elder: {
    id: "elder",
    name: "DRAGÓN ANCIANO",
    short: "ANCIANO",
    maxHp: 4800,
    dpsBase: 420,
    accent: "#E67E22",
    inner: "#F8C471",
  },
  herald: {
    id: "herald",
    name: "HERALDO DE LA GRIETA",
    short: "HERALDO",
    maxHp: 3600,
    dpsBase: 340,
    accent: "#0AC8B9",
    inner: "#7BF2E7",
  },
};

export const PRACTICE_CHAMPS = {
  nunu: {
    id: "nunu",
    ddragonId: "Nunu",
    name: "Nunu y Willump",
    skillKey: "q",
    skillName: "Q — Voracidad",
    damageType: "Daño verdadero fijo",
    tip: "Presiona Q + Smite (D/F) apenas la vida cruce el umbral cian combinado.",
    autoStacks: false,
  },
  kalista: {
    id: "kalista",
    ddragonId: "Kalista",
    name: "Kalista",
    skillKey: "e",
    skillName: "E — Desgarrar",
    damageType: "Daño por lanzas acumuladas",
    tip: "Acumula lanzas (autoataque automático o tecla A / clic en el jefe) y presiona E + Smite.",
    autoStacks: true,
    stackLabel: "Lanzas",
  },
  xayah: {
    id: "xayah",
    ddragonId: "Xayah",
    name: "Xayah",
    skillKey: "e",
    skillName: "E — Invocadora de Cuchillas",
    damageType: "Daño explosivo por plumas",
    tip: "Deja plumas detrás del objetivo (automático o tecla A / clic) y llámalas con E + Smite.",
    autoStacks: true,
    stackLabel: "Plumas",
  },
  leesin: {
    id: "leesin",
    ddragonId: "LeeSin",
    name: "Lee Sin",
    skillKey: "q",
    skillName: "Q2 — Golpe Resonante",
    damageType: "Escala con vida faltante",
    tip: "El daño de Q2 sube mientras baja la vida del objetivo. Combina Q + Smite al cruzar el umbral.",
    autoStacks: false,
  },
  chogath: {
    id: "chogath",
    ddragonId: "Chogath",
    name: "Cho'Gath",
    skillKey: "r",
    skillName: "R — Festín",
    damageType: "Daño verdadero fijo (1200+)",
    tip: "Presiona R + Smite (D/F) en simultáneo para asegurar objetivos a más de 2500 HP.",
    autoStacks: false,
  },
};

export class PracticeMode {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.width;
    this.h = ctx.height;

    const initial = ctx.practiceConfig || {};
    this.objectiveId = initial.objective || "baron";
    this.smiteDamage = Number(initial.smiteDamage || 1000);
    this.champKey = initial.champion || "nunu";
    this.drainEnabled = initial.drainEnabled !== false;

    this.pulseTime = 0;
    this.screenShake = 0;
    this.autoAttackTimer = 0.45;
    this.dashAnim = 0;
    this.returningFeathers = [];

    this.combosSecured = 0;
    this.totalAttempts = 0;
    this.bestGapMs = null;
    this.streak = 0;
    this.gold = 0;

    this.resetObjective();
  }

  setConfig(partial) {
    let needReset = false;
    if (partial.objective && PRACTICE_OBJECTIVES[partial.objective]) {
      this.objectiveId = partial.objective;
      needReset = true;
    }
    if (partial.smiteDamage) {
      this.smiteDamage = Number(partial.smiteDamage);
    }
    if (partial.champion && PRACTICE_CHAMPS[partial.champion]) {
      this.champKey = partial.champion;
      this.spearCount = 0;
      this.feathers = [];
      this.skillCd = 0;
    }
    if (typeof partial.drainEnabled === "boolean") {
      this.drainEnabled = partial.drainEnabled;
    }
    if (needReset) {
      this.resetObjective();
    }
  }

  resetObjective() {
    const obj = PRACTICE_OBJECTIVES[this.objectiveId] || PRACTICE_OBJECTIVES.baron;
    this.boss = {
      ...obj,
      x: this.w * 0.56,
      y: this.h * 0.47,
      radius: 62,
      hp: obj.maxHp,
      tickTimer: 0.14,
      burstTimer: 1.1,
      alive: true,
    };
    this.displayGhostHp = obj.maxHp;
    this.spearCount = 0;
    this.feathers = [];
    this.returningFeathers = [];
    this.smiteCd = 0;
    this.skillCd = 0;
    this.lastSkillTime = null;
    this.lastSmiteTime = null;
    this.respawnTimer = 0;
    this.feedbackBanner = null;
    this.autoAttackTimer = 0.4;
  }

  _getChamp() {
    return PRACTICE_CHAMPS[this.champKey] || PRACTICE_CHAMPS.nunu;
  }

  /** Calcula el daño actual de la habilidad elegida (dinámico para Kalista, Xayah y Lee Sin) */
  getSkillDamage() {
    if (!this.boss) return 0;
    switch (this.champKey) {
      case "nunu":
        return 1200;
      case "chogath":
        return 1350;
      case "kalista":
        return this.spearCount > 0 ? 140 + (this.spearCount - 1) * 95 : 0;
      case "xayah":
        return this.feathers.length * 145;
      case "leesin": {
        const missing = Math.max(0, this.boss.maxHp - this.boss.hp);
        return Math.min(1150, Math.round(240 + missing * 0.22));
      }
      default:
        return 1000;
    }
  }

  getCombinedThreshold() {
    const skillPart = this.skillCd <= 0 ? this.getSkillDamage() : 0;
    const smitePart = this.smiteCd <= 0 ? this.smiteDamage : 0;
    return skillPart + smitePart;
  }

  _addAutoStack() {
    if (!this.boss || !this.boss.alive) return;
    if (this.champKey === "kalista") {
      if (this.spearCount < 24) {
        this.spearCount += 1;
        this.boss.hp = Math.max(1, this.boss.hp - 62);
        this.ctx.sound.playAutoAttack();
        this.ctx.effects.addParticles(this.boss.x, this.boss.y, 4, {
          color: "#0AC8B9",
          speedMin: 30,
          speedMax: 95,
        });
      }
    } else if (this.champKey === "xayah") {
      if (this.feathers.length < 12) {
        const idx = this.feathers.length;
        const spread = -0.85 + (idx / 11) * 1.7 + (Math.random() - 0.5) * 0.08;
        const dist = 112 + (idx % 3) * 18;
        this.feathers.push({
          x: this.boss.x + Math.cos(spread) * dist,
          y: this.boss.y + Math.sin(spread) * dist,
          angle: spread,
        });
        this.boss.hp = Math.max(1, this.boss.hp - 68);
        this.ctx.sound.playAutoAttack();
        this.ctx.effects.addParticles(this.boss.x, this.boss.y, 4, {
          color: "#FF75B5",
          speedMin: 35,
          speedMax: 100,
        });
      }
    } else {
      // Básico común para ir bajando vida si el usuario clickea al objetivo
      this.boss.hp = Math.max(1, this.boss.hp - 85);
      this.ctx.sound.playAutoHit(false);
    }
  }

  _castAbility() {
    if (!this.boss || !this.boss.alive || this.skillCd > 0) return;
    const champ = this._getChamp();
    const dmg = this.getSkillDamage();

    if (dmg <= 0) {
      this.ctx.effects.triggerEdgeFlash(0.35);
      this.ctx.effects.addFloatingText(
        this.boss.x,
        this.boss.y - 68,
        this.champKey === "kalista" ? "Acumula lanzas primero (A)" : "Deja plumas primero (A)",
        { color: "#F39C12", size: 15, duration: 1.0 }
      );
      return;
    }

    const hpBefore = Math.round(this.boss.hp);
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.skillCd = 4.5;
    this.lastSkillTime = performance.now();
    this.screenShake = 7;

    if (this.champKey === "kalista") {
      this.spearCount = 0;
    } else if (this.champKey === "xayah") {
      this.returningFeathers = this.feathers.map((f) => ({
        x: f.x,
        y: f.y,
        age: 0,
        duration: 0.22,
      }));
      this.feathers = [];
    } else if (this.champKey === "leesin") {
      this.dashAnim = 0.24;
    }

    this.ctx.sound.playAutoHit(true);
    this.ctx.effects.addParticles(this.boss.x, this.boss.y, 20, {
      color: "#0AC8B9",
      speedMin: 70,
      speedMax: 240,
    });
    this.ctx.effects.addFloatingText(
      this.boss.x - 42,
      this.boss.y - 54,
      `${champ.skillKey.toUpperCase()} -${dmg}`,
      { color: "#0AC8B9", size: 21, duration: 1.15 }
    );

    this._checkExecutionResult(hpBefore, champ.skillKey.toUpperCase());
  }

  _castSmite() {
    if (!this.boss || !this.boss.alive || this.smiteCd > 0) return;
    const hpBefore = Math.round(this.boss.hp);
    this.boss.hp = Math.max(0, this.boss.hp - this.smiteDamage);
    this.smiteCd = 4.5;
    this.lastSmiteTime = performance.now();
    this.screenShake = 9;

    const killed = this.boss.hp <= 0;
    this.ctx.sound.playSmite(killed ? "success" : "cast");
    this.ctx.effects.addSmiteBolt(this.boss.x, this.boss.y, killed);
    this.ctx.effects.addFloatingText(
      this.boss.x + 48,
      this.boss.y - 54,
      `Smite -${this.smiteDamage}`,
      { color: "#FFE27A", size: 21, duration: 1.15 }
    );

    this._checkExecutionResult(hpBefore, "Smite");
  }

  _checkExecutionResult(hpBefore, triggerLabel) {
    const now = performance.now();
    const usedBothRecently =
      this.lastSkillTime !== null &&
      this.lastSmiteTime !== null &&
      Math.abs(this.lastSkillTime - this.lastSmiteTime) <= 900;

    if (this.boss.hp <= 0) {
      this.boss.alive = false;
      this.respawnTimer = 1.9;
      this.totalAttempts += 1;
      this.combosSecured += 1;
      this.streak += 1;
      this.gold += 300;

      if (usedBothRecently) {
        const gapMs = Math.round(Math.abs(this.lastSkillTime - this.lastSmiteTime));
        if (this.bestGapMs === null || gapMs < this.bestGapMs) {
          this.bestGapMs = gapMs;
        }
        this.ctx.effects.addFloatingText(this.boss.x, this.boss.y - 88, `Hit · ¡Combo en ${gapMs} ms!`, {
          color: "#2EE59D",
          size: 22,
          duration: 1.6,
        });
        this.ctx.effects.addComboCallout(this.boss.x, this.boss.y - 116, this.streak);
        this.feedbackBanner = {
          title: "¡COMBO ASEGURADO!",
          sub: `${this._getChamp().skillKey.toUpperCase()} + Smite en ${gapMs} ms · Reapareciendo objetivo...`,
          color: "#2EE59D",
        };
      } else {
        this.ctx.effects.addFloatingText(this.boss.x, this.boss.y - 88, `Hit · Asegurado (${triggerLabel})`, {
          color: "#FFE27A",
          size: 20,
          duration: 1.5,
        });
        this.feedbackBanner = {
          title: "OBJETIVO ASEGURADO",
          sub: `Ejecutado con ${triggerLabel} desde ${hpBefore} HP · Reapareciendo...`,
          color: "#FFE27A",
        };
      }
      return;
    }

    // Si ya usó ambas herramientas (Habilidad + Smite) y el objetivo quedó vivo -> feedback de timing
    if (this.skillCd > 0 && this.smiteCd > 0) {
      const leftover = Math.round(this.boss.hp);
      this.totalAttempts += 1;
      this.streak = 0;
      this.ctx.effects.triggerEdgeFlash(0.65);
      this.ctx.effects.addFloatingText(this.boss.x, this.boss.y - 86, `Fallo · Quedó a ${leftover} HP`, {
        color: "#FF5A65",
        size: 19,
        duration: 1.4,
      });
      this.feedbackBanner = {
        title: `QUEDÓ A ${leftover} HP`,
        sub: "Espera un instante más hasta cruzar la marca cian. Puedes reiniciar o esperar enfriamiento.",
        color: "#FF5A65",
      };
    }
  }

  onKeyDown(key) {
    const champ = this._getChamp();
    const smiteKey = (this.ctx.keybinds.smite || "d").toLowerCase();
    const attackKey = (this.ctx.keybinds.attackMove || "a").toLowerCase();

    if (key === champ.skillKey) {
      this._castAbility();
    } else if (key === smiteKey || key === "d" || key === "f") {
      this._castSmite();
    } else if (key === attackKey) {
      this._addAutoStack();
    } else if (key === "t") {
      // Tecla rápida opcional para reiniciar objetivo
      this.resetObjective();
    }
  }

  onMouseDown(button, x, y) {
    if (!this.boss || !this.boss.alive) return;
    const onBoss = Math.hypot(x - this.boss.x, y - this.boss.y) <= this.boss.radius + 32;
    if (onBoss && (button === 0 || button === 2)) {
      this._addAutoStack();
    }
  }

  onMouseMove(x, y) {
    if (!this.boss) return;
    const onBoss = Math.hypot(x - this.boss.x, y - this.boss.y) <= this.boss.radius + 32;
    this.ctx.setCursor(onBoss && this.boss.alive ? "crosshair" : "default");
  }

  update(dt) {
    this.pulseTime += dt;
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 24);
    if (this.dashAnim > 0) this.dashAnim = Math.max(0, this.dashAnim - dt);
    if (this.smiteCd > 0) this.smiteCd = Math.max(0, this.smiteCd - dt);
    if (this.skillCd > 0) this.skillCd = Math.max(0, this.skillCd - dt);

    // Animación de plumas de Xayah regresando
    this.returningFeathers = this.returningFeathers.filter((f) => {
      f.age += dt;
      return f.age < f.duration;
    });

    if (!this.boss) return;

    if (!this.boss.alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.resetObjective();
      }
      return;
    }

    this.displayGhostHp += (this.boss.hp - this.displayGhostHp) * Math.min(1, dt * 8);

    // Acumulación automática suave de lanzas/plumas en Kalista y Xayah si el drenado está activo
    const champ = this._getChamp();
    if (this.drainEnabled && champ.autoStacks) {
      this.autoAttackTimer -= dt;
      if (this.autoAttackTimer <= 0) {
        this.autoAttackTimer = 0.62;
        this._addAutoStack();
      }
    }

    // Drenado irregular de equipo aliado para simular un objetivo real (pausable)
    if (this.drainEnabled) {
      this.boss.tickTimer -= dt;
      if (this.boss.tickTimer <= 0) {
        this.boss.tickTimer = 0.14 + Math.random() * 0.14;
        const dmg = Math.round(this.boss.dpsBase * this.boss.tickTimer * (0.6 + Math.random() * 0.8));
        this.boss.hp = Math.max(120, this.boss.hp - dmg);
      }

      this.boss.burstTimer -= dt;
      if (this.boss.burstTimer <= 0 && this.boss.hp > 900) {
        this.boss.burstTimer = 1.0 + Math.random() * 1.1;
        const burst = Math.round(180 + Math.random() * 240);
        this.boss.hp = Math.max(120, this.boss.hp - burst);
        this.ctx.effects.addFloatingText(
          this.boss.x + (Math.random() - 0.5) * 70,
          this.boss.y - 10,
          `-${burst}`,
          { color: "#D8D2C5", size: 13, duration: 0.55 }
        );
      }
    }
  }

  _drawBossHpBar(ctx) {
    const boss = this.boss;
    if (!boss) return;

    const barW = Math.min(720, this.w - 80);
    const barH = 40;
    const x = (this.w - barW) / 2;
    const y = 34;

    const skillDmg = this.getSkillDamage();
    const combined = skillDmg + this.smiteDamage;
    const hpRatio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
    const ghostRatio = Math.max(0, Math.min(1, this.displayGhostHp / boss.maxHp));
    const smiteRatio = Math.min(1, this.smiteDamage / boss.maxHp);
    const comboRatio = Math.min(1, combined / boss.maxHp);
    const inComboRange = boss.alive && boss.hp <= combined;
    const inSmiteRange = boss.alive && boss.hp <= this.smiteDamage;

    ctx.save();

    ctx.font = "800 13px 'Cinzel', Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillStyle = boss.inner;
    ctx.fillText(`MODO DE PRUEBA · ${boss.name}`, x, y - 10);

    ctx.textAlign = "right";
    ctx.font = "800 12px 'Inter', sans-serif";
    ctx.fillStyle = inComboRange ? "#2EE59D" : COLORS.cyan;
    const champ = this._getChamp();
    ctx.fillText(
      inComboRange
        ? `¡EN RANGO DE COMBO! PRESIONA [${champ.skillKey.toUpperCase()} + ${this.ctx.keybinds.smite.toUpperCase()}/F]`
        : `UMBRAL COMBINADO: ${combined.toLocaleString("es-AR")} HP`,
      x + barW,
      y - 10
    );

    ctx.fillStyle = "#020914";
    ctx.beginPath();
    ctx.roundRect(x - 4, y - 4, barW + 8, barH + 8, 8);
    ctx.fill();
    ctx.strokeStyle = inComboRange ? "#2EE59D" : COLORS.gold;
    ctx.lineWidth = inComboRange ? 2.6 : 1.8;
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 226, 122, 0.3)";
    ctx.fillRect(x, y, barW * ghostRatio, barH);

    ctx.fillStyle = inSmiteRange ? "#2EE59D" : inComboRange ? "#0AC8B9" : boss.accent;
    ctx.fillRect(x, y, barW * hpRatio, barH);

    // Marca dorada: Solo Smite
    const smiteX = x + barW * smiteRatio;
    ctx.fillStyle = "#FFE27A";
    ctx.fillRect(smiteX - 2, y - 6, 4, barH + 12);

    // Marca cian: Habilidad + Smite
    const comboX = x + barW * comboRatio;
    ctx.fillStyle = "#0AC8B9";
    ctx.fillRect(comboX - 2, y - 7, 4, barH + 14);

    // Etiquetas pequeñas debajo de cada marca
    ctx.font = "800 10px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#FFE27A";
    ctx.fillText(`Smite ${this.smiteDamage}`, smiteX, y + barH + 16);

    if (Math.abs(comboX - smiteX) > 64) {
      ctx.fillStyle = "#0AC8B9";
      ctx.fillText(`Combo ${combined}`, comboX, y + barH + 16);
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 22px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#010A13";
    ctx.lineWidth = 4;
    const hpText = `${Math.max(0, Math.round(boss.hp)).toLocaleString("es-AR")} HP`;
    ctx.strokeText(hpText, x + barW / 2, y + barH / 2 + 1);
    ctx.fillText(hpText, x + barW / 2, y + barH / 2 + 1);

    ctx.restore();
  }

  _drawComboCalculatorCard(ctx) {
    const champ = this._getChamp();
    const skillDmg = this.getSkillDamage();
    const combined = skillDmg + this.smiteDamage;
    const readyToExecute = this.boss && this.boss.alive && this.boss.hp <= combined;

    const x = 22;
    const y = 118;
    const w = 278;
    const h = 236;

    ctx.save();
    ctx.fillStyle = "rgba(4, 13, 27, 0.94)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = readyToExecute ? "#2EE59D" : COLORS.gold;
    ctx.lineWidth = readyToExecute ? 2 : 1.4;
    ctx.stroke();

    ctx.fillStyle = COLORS.cyan;
    ctx.font = "800 10.5px 'Inter', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("CALCULADORA DE EJECUCIÓN", x + 14, y + 22);

    ctx.fillStyle = COLORS.goldBright;
    ctx.font = "800 14px 'Cinzel', Georgia, serif";
    ctx.fillText(champ.name, x + 14, y + 43);

    ctx.fillStyle = "#A09B8C";
    ctx.font = "600 11.5px 'Inter', sans-serif";
    ctx.fillText(`${champ.skillName} · ${champ.damageType}`, x + 14, y + 61);

    // Fila 1: Daño de habilidad
    ctx.fillStyle = "#0A1B33";
    ctx.fillRect(x + 12, y + 76, w - 24, 34);
    ctx.fillStyle = "#D8D2C5";
    ctx.font = "700 12px 'Inter', sans-serif";
    let extraTag = "";
    if (this.champKey === "kalista") extraTag = ` (${this.spearCount} lanzas)`;
    if (this.champKey === "xayah") extraTag = ` (${this.feathers.length} plumas)`;
    ctx.fillText(`[${champ.skillKey.toUpperCase()}] Habilidad${extraTag}`, x + 20, y + 97);
    ctx.textAlign = "right";
    ctx.fillStyle = COLORS.cyan;
    ctx.font = "800 14px 'Inter', sans-serif";
    ctx.fillText(`${skillDmg.toLocaleString("es-AR")} HP`, x + w - 20, y + 97);

    // Fila 2: Daño de Smite
    ctx.textAlign = "left";
    ctx.fillStyle = "#0A1B33";
    ctx.fillRect(x + 12, y + 116, w - 24, 34);
    ctx.fillStyle = "#D8D2C5";
    ctx.font = "700 12px 'Inter', sans-serif";
    ctx.fillText(`[${this.ctx.keybinds.smite.toUpperCase()} / F] Smite`, x + 20, y + 137);
    ctx.textAlign = "right";
    ctx.fillStyle = "#FFE27A";
    ctx.font = "800 14px 'Inter', sans-serif";
    ctx.fillText(`${this.smiteDamage.toLocaleString("es-AR")} HP`, x + w - 20, y + 137);

    // Fila 3: Umbral Total Combinado
    ctx.textAlign = "left";
    ctx.fillStyle = readyToExecute ? "rgba(46, 229, 157, 0.2)" : "rgba(10, 200, 185, 0.14)";
    ctx.fillRect(x + 12, y + 158, w - 24, 42);
    ctx.strokeStyle = readyToExecute ? "#2EE59D" : COLORS.cyan;
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x + 12, y + 158, w - 24, 42);

    ctx.fillStyle = readyToExecute ? "#2EE59D" : COLORS.goldBright;
    ctx.font = "800 11px 'Inter', sans-serif";
    ctx.fillText(readyToExecute ? "¡EJECUTA AHORA!" : "UMBRAL TOTAL", x + 20, y + 183);
    ctx.textAlign = "right";
    ctx.font = "900 18px 'Inter', sans-serif";
    ctx.fillText(`${combined.toLocaleString("es-AR")} HP`, x + w - 20, y + 184);

    // Estadísticas de práctica
    ctx.textAlign = "left";
    ctx.fillStyle = "#A09B8C";
    ctx.font = "600 11px 'Inter', sans-serif";
    const gapStr = this.bestGapMs !== null ? `${this.bestGapMs} ms` : "—";
    ctx.fillText(`Asegurados: ${this.combosSecured}  ·  Mejor timing: ${gapStr}`, x + 14, y + 221);

    ctx.restore();
  }

  render(ctx) {
    ctx.save();
    if (this.screenShake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * this.screenShake,
        (Math.random() - 0.5) * this.screenShake
      );
    }

    drawArenaFloor(ctx, this.w, this.h, "pit");

    const boss = this.boss;
    const champ = this._getChamp();
    if (boss) {
      const cx = boss.x;
      const cy = boss.y;
      const combined = this.getSkillDamage() + this.smiteDamage;
      const inCombo = boss.alive && boss.hp <= combined;

      // Círculo rúnico del foso
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 168, 0, Math.PI * 2);
      ctx.strokeStyle = inCombo ? "rgba(46, 229, 157, 0.55)" : "rgba(200, 155, 60, 0.25)";
      ctx.lineWidth = inCombo ? 3 : 2;
      ctx.stroke();

      // Plumas de Xayah detrás del objetivo
      if (this.champKey === "xayah" && this.feathers.length) {
        for (const f of this.feathers) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.angle);
          ctx.fillStyle = "#FF75B5";
          ctx.beginPath();
          ctx.moveTo(-12, 0);
          ctx.lineTo(12, -5);
          ctx.lineTo(12, 5);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#FFE27A";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Plumas volviendo al jugador
      const playerX = cx - 220;
      const playerY = cy + 26;
      for (const rf of this.returningFeathers) {
        const t = rf.age / rf.duration;
        const fx = rf.x + (playerX - rf.x) * t;
        const fy = rf.y + (playerY - rf.y) * t;
        ctx.fillStyle = "#FFE27A";
        ctx.fillRect(fx - 5, fy - 5, 10, 10);
      }

      // Núcleo del objetivo
      ctx.fillStyle = boss.alive ? "rgba(10, 200, 185, 0.14)" : "rgba(255,255,255,0.05)";
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius + (inCombo ? 14 : 8), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = boss.alive ? boss.accent : "#1F2A3C";
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = boss.alive ? boss.inner : "#334155";
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius * 0.66, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = inCombo ? "#2EE59D" : COLORS.gold;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Lanzas de Kalista clavadas visualmente en el borde del jefe
      if (this.champKey === "kalista" && this.spearCount > 0) {
        const visibleSpears = Math.min(18, this.spearCount);
        ctx.strokeStyle = "#0AC8B9";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i < visibleSpears; i++) {
          const ang = (i / visibleSpears) * Math.PI * 2;
          ctx.moveTo(cx + Math.cos(ang) * (boss.radius - 4), cy + Math.sin(ang) * (boss.radius - 4));
          ctx.lineTo(cx + Math.cos(ang) * (boss.radius + 20), cy + Math.sin(ang) * (boss.radius + 20));
        }
        ctx.stroke();
      }

      ctx.fillStyle = "#091428";
      ctx.font = "900 17px 'Cinzel', Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(boss.short, cx, cy - 6);
      ctx.font = "800 11px 'Inter', sans-serif";
      ctx.fillText(`COMBO ≤ ${combined}`, cx, cy + 16);
      ctx.restore();

      // Retrato del campeón de práctica (con desplazamiento en Lee Sin Q2)
      const dashOffset = this.dashAnim > 0 ? Math.sin((this.dashAnim / 0.24) * Math.PI) * 145 : 0;
      drawChampionUnit(ctx, {
        x: playerX + dashOffset,
        y: playerY,
        radius: 26,
        image: this.ctx.getImage(`champ:${champ.ddragonId}`),
        fallbackText: champ.name,
        borderColor: this.skillCd <= 0 ? COLORS.cyan : "#5B4A27",
        showHpBar: false,
        label: `${champ.name} [${champ.skillKey.toUpperCase()}]`,
      });
    }

    this._drawBossHpBar(ctx);
    this._drawComboCalculatorCard(ctx);
    this.ctx.effects.drawOverlay(ctx);

    if (this.feedbackBanner) {
      ctx.save();
      ctx.fillStyle = "rgba(3, 10, 22, 0.92)";
      ctx.beginPath();
      ctx.roundRect(this.w * 0.56 - 230, this.h * 0.67, 460, 68, 10);
      ctx.fill();
      ctx.strokeStyle = this.feedbackBanner.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = this.feedbackBanner.color;
      ctx.font = "800 17px 'Cinzel', Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(this.feedbackBanner.title, this.w * 0.56, this.h * 0.67 + 26);

      ctx.fillStyle = COLORS.goldBright;
      ctx.font = "600 12.5px 'Inter', sans-serif";
      ctx.fillText(this.feedbackBanner.sub, this.w * 0.56, this.h * 0.67 + 49);
      ctx.restore();
    }

    drawBottomHud(ctx, this.w, this.h, {
      championName: champ.name,
      championImage: this.ctx.getImage(`champ:${champ.ddragonId}`),
      level: 16,
      hp: 2100,
      maxHp: 2100,
      resourceRatio: this.skillCd <= 0 ? 1 : 1 - this.skillCd / 4.5,
      resourceColor: this.skillCd <= 0 ? COLORS.cyan : "#5B748A",
      attackSpeed: 1.65,
      gold: this.gold,
      streak: this.streak,
      showSmite: true,
      smiteImage: this.ctx.getImage("spell:smite"),
      smiteCd: this.smiteCd,
      smiteMaxCd: 4.5,
      smiteKey: this.ctx.keybinds.smite,
      highlightSmite: Boolean(this.boss && this.boss.alive && this.boss.hp <= this.getSkillDamage() + this.smiteDamage),
      itemImages: ["berserkers", "kraken_slayer", "infinity_edge"].map((k) =>
        this.ctx.getImage(`item:${k}`)
      ),
    });

    this.ctx.effects.drawEdgeFlash(ctx, this.w, this.h);
    ctx.restore();
  }
}
