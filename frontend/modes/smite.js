/**
 * Mode 3: Smite Fight Simulator
 * 5 consecutive rounds against Baron Nashor / Elder Dragon with irregular DPS
 * and unpredictable burst combos. Press Smite (D/F) right below 600/900/1200 HP.
 */

import {
  COLORS,
  drawArenaFloor,
  drawBottomHud,
  drawChampionUnit,
} from "/hud.js?v=4";

const TIERS = {
  "600": {
    label: "600 · Base",
    threshold: 600,
    startHpMin: 2600,
    startHpMax: 3400,
    dpsBase: 410,
    burstMin: 210,
    burstMax: 440,
    enemyReactMin: 360,
    enemyReactMax: 610,
  },
  "1000": {
    label: "1000 · Mejorado",
    threshold: 1000,
    startHpMin: 3800,
    startHpMax: 4800,
    dpsBase: 560,
    burstMin: 300,
    burstMax: 620,
    enemyReactMin: 295,
    enemyReactMax: 510,
  },
  "1400": {
    label: "1400 · Completo",
    threshold: 1400,
    startHpMin: 4800,
    startHpMax: 6200,
    dpsBase: 710,
    burstMin: 400,
    burstMax: 820,
    enemyReactMin: 240,
    enemyReactMax: 445,
  },
};

const BURST_EVENTS = [
  "4º tiro de Jhin",
  "R de Lux",
  "Q2 de Lee Sin",
  "Pasiva de Kai'Sa",
  "R de Syndra",
  "Combo de Ezreal",
  "Q aislada de Kha'Zix",
];

const TOTAL_ROUNDS = 5;

export class SmiteMode {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.width;
    this.h = ctx.height;
    this.tier = TIERS[ctx.difficulty] || TIERS["1000"];

    this.round = 0;
    this.phase = "active"; // 'active' | 'intermission'
    this.intermissionTimer = 0;
    this.roundBanner = null;

    this.boss = null;
    this.displayGhostHp = 0;
    this.enemyJunglerId = "LeeSin";
    this.burstFeed = [];
    this.smiteCd = 0;
    this.pulseTime = 0;

    // Metrics
    this.results = [];
    this.securedCount = 0;
    this.earlySmites = 0;
    this.gold = 0;
    this.streak = 0;
    this.screenShake = 0;
    this.finished = false;

    this._startNextRound();
  }

  _startNextRound() {
    this.round += 1;
    if (this.round > TOTAL_ROUNDS) {
      this._finishSession();
      return;
    }

    const isBaron = this.round % 2 === 1;
    const maxHp = Math.round(
      this.tier.startHpMin + Math.random() * (this.tier.startHpMax - this.tier.startHpMin)
    );
    const junglers = ["LeeSin", "Khazix", "Vi", "Kayn", "Elise", "Nidalee"];
    this.enemyJunglerId = junglers[(this.round - 1 + Math.floor(Math.random() * 3)) % junglers.length];

    this.boss = {
      name: isBaron ? "BARÓN NASHOR" : "DRAGÓN ANCIANO",
      isBaron,
      x: this.w / 2,
      y: this.h * 0.47,
      radius: 62,
      hp: maxHp,
      maxHp,
      lethalEnteredAt: null,
      enemySmiteDelayMs:
        this.tier.enemyReactMin +
        Math.random() * (this.tier.enemyReactMax - this.tier.enemyReactMin),
      tickTimer: 0.14,
      burstTimer: 0.75 + Math.random() * 0.8,
      resolved: false,
    };

    this.displayGhostHp = maxHp;
    this.phase = "active";
    this.smiteCd = 0;
    this.roundBanner = null;
    this.burstFeed = [];
  }

  _triggerSmite() {
    if (this.finished || this.phase !== "active" || !this.boss || this.boss.resolved) return;

    this.boss.resolved = true;
    this.smiteCd = 15;
    const hpBefore = Math.round(this.boss.hp);

    if (this.boss.hp <= this.tier.threshold) {
      // SUCCESSFUL SECURE!
      const reactionMs = this.boss.lethalEnteredAt
        ? Math.max(15, Math.round(performance.now() - this.boss.lethalEnteredAt))
        : 0;
      this.boss.hp = 0;
      this.securedCount += 1;
      this.streak += 1;
      this.gold += this.boss.isBaron ? 300 : 250;
      this.screenShake = 11;

      this.results.push({
        round: this.round,
        boss: this.boss.name,
        secured: true,
        early: false,
        hpRemaining: hpBefore,
        reactionMs,
      });

      this.ctx.sound.playSmite("success");
      this.ctx.effects.addSmiteBolt(this.boss.x, this.boss.y, true);
      this.ctx.effects.addFloatingText(this.boss.x, this.boss.y - 76, "Hit · +650", {
        color: "#FFE27A",
        size: 24,
        duration: 1.5,
      });
      this.ctx.effects.addFloatingText(
        this.boss.x,
        this.boss.y - 44,
        `${hpBefore} HP · ${reactionMs} ms`,
        {
          color: COLORS.cyan,
          size: 16,
          duration: 1.5,
        }
      );
      this.ctx.effects.addComboCallout(this.boss.x, this.boss.y - 104, this.streak);

      this.roundBanner = {
        title: "OBJETIVO ASEGURADO",
        sub: `Smite a ${hpBefore} HP · Reacción: ${reactionMs} ms`,
        color: "#2EE59D",
      };
    } else {
      // SMITE TEMPRANO
      const leftover = Math.round(this.boss.hp - this.tier.threshold);
      this.boss.hp = leftover;
      this.earlySmites += 1;
      this.streak = 0;
      this.screenShake = 9;

      this.results.push({
        round: this.round,
        boss: this.boss.name,
        secured: false,
        early: true,
        hpRemaining: hpBefore,
        reactionMs: null,
      });

      this.ctx.sound.playSmite("fail");
      this.ctx.effects.triggerEdgeFlash(0.85);
      this.ctx.effects.addSmiteBolt(this.boss.x, this.boss.y, false);
      this.ctx.effects.addFloatingText(
        this.boss.x,
        this.boss.y - 70,
        `Fallo · Smite temprano (${leftover} HP)`,
        {
          color: "#FF5A65",
          size: 19,
          duration: 1.5,
        }
      );

      this.roundBanner = {
        title: "FALLO · SMITE TEMPRANO",
        sub: `Quedó a ${leftover} HP y ${this.enemyJunglerId} lo aseguró`,
        color: "#FF4655",
      };
    }

    this.phase = "intermission";
    this.intermissionTimer = 1.85;
  }

  _enemySteal() {
    if (!this.boss || this.boss.resolved) return;
    this.boss.resolved = true;
    const hpLeft = Math.round(this.boss.hp);
    this.boss.hp = 0;
    this.streak = 0;
    this.screenShake = 10;

    this.results.push({
      round: this.round,
      boss: this.boss.name,
      secured: false,
      early: false,
      hpRemaining: hpLeft,
      reactionMs: null,
    });

    this.ctx.sound.playSmite("fail");
    this.ctx.effects.triggerEdgeFlash(0.9);
    this.ctx.effects.addSmiteBolt(this.boss.x, this.boss.y, false);
    this.ctx.effects.addFloatingText(this.boss.x, this.boss.y - 70, "Fallo · ¡Objetivo robado!", {
      color: "#FF4655",
      size: 20,
      duration: 1.5,
    });

    this.roundBanner = {
      title: "FALLO · OBJETIVO ROBADO",
      sub: `${this.enemyJunglerId} tiró Smite en ${Math.round(this.boss.enemySmiteDelayMs)} ms`,
      color: "#FF4655",
    };

    this.phase = "intermission";
    this.intermissionTimer = 1.85;
  }

  onKeyDown(key) {
    if (this.finished) return;
    const smiteKey = (this.ctx.keybinds.smite || "d").toLowerCase();
    if (key === smiteKey || key === "d" || key === "f") {
      this._triggerSmite();
    }
  }

  onMouseMove(x, y) {
    if (this.finished || !this.boss) return;
    const overBoss = Math.hypot(x - this.boss.x, y - this.boss.y) <= this.boss.radius + 26;
    this.ctx.setCursor(overBoss && this.phase === "active" ? "crosshair" : "default");
  }

  onMouseDown(button, x, y) {
    if (this.finished || this.phase !== "active" || !this.boss) return;
    // Allow clicking directly on the boss with left-click as an extra trigger if desired
    if (button === 0 && Math.hypot(x - this.boss.x, y - this.boss.y) <= this.boss.radius + 26) {
      this._triggerSmite();
    }
  }

  update(dt) {
    if (this.finished) return;
    this.pulseTime += dt;
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 24);
    if (this.smiteCd > 0) this.smiteCd = Math.max(0, this.smiteCd - dt);

    if (this.phase === "intermission") {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) {
        this._startNextRound();
      }
      return;
    }

    const boss = this.boss;
    if (!boss || boss.resolved) return;

    // Smooth ghost HP bar catch-up
    this.displayGhostHp += (boss.hp - this.displayGhostHp) * Math.min(1, dt * 8);

    // Steady irregular team DPS ticks
    boss.tickTimer -= dt;
    if (boss.tickTimer <= 0) {
      boss.tickTimer = 0.1 + Math.random() * 0.14;
      const dmg = Math.round(this.tier.dpsBase * boss.tickTimer * (0.55 + Math.random() * 1.05));
      boss.hp = Math.max(1, boss.hp - dmg);
      if (Math.random() < 0.45) {
        this.ctx.effects.addFloatingText(
          boss.x + (Math.random() - 0.5) * 90,
          boss.y + (Math.random() - 0.5) * 45,
          `-${dmg}`,
          {
            color: "#D8D2C5",
            size: 13,
            duration: 0.55,
          }
        );
      }
    }

    // Sudden unpredictable ability bursts
    boss.burstTimer -= dt;
    if (boss.burstTimer <= 0 && boss.hp > 220) {
      boss.burstTimer = 0.65 + Math.random() * 0.95;
      const burstDmg = Math.round(
        this.tier.burstMin + Math.random() * (this.tier.burstMax - this.tier.burstMin)
      );
      boss.hp = Math.max(1, boss.hp - burstDmg);
      const spellName = BURST_EVENTS[Math.floor(Math.random() * BURST_EVENTS.length)];
      this.burstFeed.unshift({ text: `${spellName} -${burstDmg}`, age: 0 });
      if (this.burstFeed.length > 4) this.burstFeed.pop();

      this.ctx.effects.addParticles(boss.x, boss.y, 14, {
        color: COLORS.critOrange,
        speedMin: 50,
        speedMax: 180,
      });
      this.ctx.effects.addFloatingText(
        boss.x + (Math.random() - 0.5) * 70,
        boss.y - 10,
        `-${burstDmg}!`,
        {
          color: COLORS.critOrange,
          size: 19,
          duration: 0.75,
        }
      );
    }

    this.burstFeed.forEach((f) => (f.age += dt));

    // Check lethal threshold entry
    if (boss.hp <= this.tier.threshold) {
      if (boss.lethalEnteredAt === null) {
        boss.lethalEnteredAt = performance.now();
      }
      const elapsedInLethal = performance.now() - boss.lethalEnteredAt;
      if (elapsedInLethal >= boss.enemySmiteDelayMs || boss.hp <= 40) {
        this._enemySteal();
      }
    }
  }

  _finishSession() {
    if (this.finished) return;
    this.finished = true;

    const securedResults = this.results.filter((r) => r.secured);
    const secureRatePct = (this.securedCount / TOTAL_ROUNDS) * 100;
    const avgReactionMs = securedResults.length
      ? Math.round(
          securedResults.reduce((s, r) => s + (r.reactionMs || 0), 0) / securedResults.length
        )
      : 0;
    const avgHpRemaining = securedResults.length
      ? Math.round(
          securedResults.reduce((s, r) => s + (r.hpRemaining || 0), 0) / securedResults.length
        )
      : 0;

    const speedBonus = avgReactionMs > 0 ? Math.max(0, 500 - avgReactionMs) * 2.5 : 0;
    const score = Math.max(
      0,
      Math.round(this.securedCount * 650 + speedBonus - this.earlySmites * 140)
    );

    const grade =
      this.securedCount === 5 && avgReactionMs > 0 && avgReactionMs < 240
        ? "S+"
        : this.securedCount === 5
          ? "S"
          : this.securedCount === 4
            ? "A"
            : this.securedCount >= 3
              ? "B"
              : "C";

    this.ctx.onFinish({
      score,
      grade,
      difficultyLabel: this.tier.label,
      headline:
        this.securedCount >= 4
          ? "¡Maestro del Smite!"
          : this.securedCount >= 2
            ? "Duelo de Smitear finalizado"
            : "Derrota",
      metrics: {
        secured_count: this.securedCount,
        total_rounds: TOTAL_ROUNDS,
        secure_rate_pct: Number(secureRatePct.toFixed(1)),
        avg_reaction_ms: avgReactionMs,
        avg_hp_remaining: avgHpRemaining,
        early_smites: this.earlySmites,
        rounds: this.results,
      },
      displayMetrics: [
        { label: "Asegurados", value: `${this.securedCount} / ${TOTAL_ROUNDS} (${secureRatePct.toFixed(0)}%)` },
        { label: "Reacción prom.", value: avgReactionMs ? `${avgReactionMs} ms` : "—" },
        { label: "HP restante prom.", value: avgHpRemaining ? `${avgHpRemaining} HP` : "—" },
        { label: "Fallos tempranos", value: String(this.earlySmites) },
        { label: "Umbral Smite", value: `${this.tier.threshold} HP` },
        { label: "Oro ganado", value: `${this.gold}g` },
      ],
    });
  }

  _drawBossHpBar(ctx) {
    const boss = this.boss;
    if (!boss) return;

    const barW = Math.min(720, this.w - 80);
    const barH = 38;
    const x = (this.w - barW) / 2;
    const y = 34;

    const hpRatio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
    const ghostRatio = Math.max(0, Math.min(1, this.displayGhostHp / boss.maxHp));
    const thresholdRatio = Math.min(1, this.tier.threshold / boss.maxHp);
    const isLethal = boss.hp > 0 && boss.hp <= this.tier.threshold;

    ctx.save();

    // Round & boss title above bar
    ctx.font = "800 13px 'Cinzel', Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillStyle = boss.isBaron ? "#C78DFF" : "#FF9F43";
    ctx.fillText(`RONDA ${this.round}/${TOTAL_ROUNDS} · ${boss.name}`, x, y - 10);

    ctx.textAlign = "right";
    ctx.fillStyle = isLethal ? "#2EE59D" : COLORS.gold;
    ctx.font = "800 12px 'Inter', sans-serif";
    ctx.fillText(
      isLethal
        ? `¡RANGO LETAL! PRESIONA [${this.ctx.keybinds.smite.toUpperCase()} / F]`
        : `UMBRAL SMITE: ${this.tier.threshold} HP`,
      x + barW,
      y - 10
    );

    // Outer frame
    ctx.fillStyle = "rgba(2, 9, 20, 0.94)";
    ctx.beginPath();
    ctx.roundRect(x - 4, y - 4, barW + 8, barH + 8, 8);
    ctx.fill();
    ctx.strokeStyle = isLethal ? "#2EE59D" : COLORS.gold;
    ctx.lineWidth = isLethal ? 2.6 : 1.8;
    ctx.stroke();

    // Damage drain ghost trail
    ctx.fillStyle = "rgba(255, 226, 122, 0.35)";
    ctx.fillRect(x, y, barW * ghostRatio, barH);

    // Actual HP fill (flat crisp color — zero per-frame gradient)
    ctx.fillStyle = isLethal ? "#2EE59D" : boss.isBaron ? "#9B4CE8" : "#E66A2C";
    ctx.fillRect(x, y, barW * hpRatio, barH);

    // Smite Threshold Vertical Marker (flat crisp gold)
    const markerX = x + barW * thresholdRatio;
    ctx.fillStyle = "#FFE27A";
    ctx.fillRect(markerX - 2, y - 6, 4, barH + 12);

    // Exact numeric HP in center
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
    if (boss) {
      const cx = boss.x;
      const cy = boss.y;
      const accent = boss.isBaron ? "#9B59B6" : "#F39C12";
      const isLethal = boss.hp > 0 && boss.hp <= this.tier.threshold;

      // Pit runic circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 175, 0, Math.PI * 2);
      ctx.strokeStyle = isLethal ? "rgba(46, 229, 157, 0.55)" : "rgba(200, 155, 60, 0.25)";
      ctx.lineWidth = isLethal ? 3 : 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 120 + Math.sin(this.pulseTime * 4) * 5, 0, Math.PI * 2);
      ctx.strokeStyle = boss.isBaron ? "rgba(176, 92, 255, 0.3)" : "rgba(255, 140, 50, 0.3)";
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Stylized Boss Core Entity (flat layered circles — zero radial gradient)
      ctx.fillStyle = boss.isBaron ? "rgba(155, 89, 182, 0.28)" : "rgba(243, 156, 18, 0.28)";
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius + (isLethal ? 14 : 9), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = boss.isBaron ? "#C792F5" : "#F8C471";
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius * 0.68, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isLethal ? "#2EE59D" : COLORS.gold;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, boss.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Boss Emblem Text
      ctx.fillStyle = "#091428";
      ctx.font = "900 18px 'Cinzel', Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(boss.isBaron ? "BARÓN" : "ANCIANO", cx, cy - 6);
      ctx.font = "800 11px 'Inter', sans-serif";
      ctx.fillText(`SMITE ≤ ${this.tier.threshold}`, cx, cy + 16);
      ctx.restore();

      // Player champion on left of pit
      drawChampionUnit(ctx, {
        x: cx - 220,
        y: cy + 36,
        radius: 25,
        image: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
        fallbackText: this.ctx.champion.name,
        borderColor: COLORS.cyan,
        showHpBar: false,
        label: "Tú (Aliado)",
      });

      // Enemy jungler contesting on right of pit
      drawChampionUnit(ctx, {
        x: cx + 220,
        y: cy - 28,
        radius: 25,
        image: this.ctx.getImage(`champ:${this.enemyJunglerId}`),
        fallbackText: this.enemyJunglerId,
        borderColor: "#FF4655",
        showHpBar: false,
        label: `${this.enemyJunglerId} (Rival)`,
      });

      // Live Burst Damage Feed (left side)
      ctx.save();
      ctx.font = "700 12px 'Inter', sans-serif";
      ctx.textAlign = "left";
      this.burstFeed.forEach((entry, idx) => {
        const alpha = Math.max(0.25, 1 - idx * 0.22);
        ctx.fillStyle = `rgba(255, 159, 67, ${alpha})`;
        ctx.fillText(`⚡ ${entry.text}`, 26, 130 + idx * 22);
      });
      ctx.restore();

      // Round Scoreboard dots (right side)
      ctx.save();
      for (let i = 0; i < TOTAL_ROUNDS; i++) {
        const rx = this.w - 170 + i * 30;
        const ry = 128;
        const res = this.results[i];
        ctx.beginPath();
        ctx.arc(rx, ry, 9, 0, Math.PI * 2);
        ctx.fillStyle = !res ? "rgba(255,255,255,0.1)" : res.secured ? "#2EE59D" : "#FF4655";
        ctx.fill();
        ctx.strokeStyle = i + 1 === this.round ? COLORS.goldBright : "rgba(200,155,60,0.4)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    this._drawBossHpBar(ctx);
    this.ctx.effects.drawOverlay(ctx);

    // Intermission Banner
    if (this.phase === "intermission" && this.roundBanner) {
      ctx.save();
      ctx.fillStyle = "rgba(3, 10, 22, 0.88)";
      ctx.beginPath();
      ctx.roundRect(this.w / 2 - 220, this.h * 0.65, 440, 74, 10);
      ctx.fill();
      ctx.strokeStyle = this.roundBanner.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = this.roundBanner.color;
      ctx.font = "800 18px 'Cinzel', Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(this.roundBanner.title, this.w / 2, this.h * 0.65 + 29);

      ctx.fillStyle = COLORS.goldBright;
      ctx.font = "600 13px 'Inter', sans-serif";
      ctx.fillText(this.roundBanner.sub, this.w / 2, this.h * 0.65 + 53);
      ctx.restore();
    }

    // Bottom LoL HUD
    drawBottomHud(ctx, this.w, this.h, {
      championName: this.ctx.champion.name,
      championImage: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
      level: 16,
      hp: 1850,
      maxHp: 1850,
      resourceRatio: 1,
      attackSpeed: 1.5,
      gold: this.gold,
      streak: this.streak,
      showSmite: true,
      smiteImage: this.ctx.getImage("spell:smite"),
      smiteCd: this.smiteCd,
      smiteMaxCd: 15,
      smiteKey: this.ctx.keybinds.smite,
      highlightSmite: Boolean(this.boss && this.boss.hp <= this.tier.threshold && this.boss.hp > 0),
      itemImages: ["berserkers", "kraken_slayer", "infinity_edge"].map((k) =>
        this.ctx.getImage(`item:${k}`)
      ),
    });

    this.ctx.effects.drawEdgeFlash(ctx, this.w, this.h);
    ctx.restore();
  }
}
