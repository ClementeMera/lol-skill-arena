/**
 * Modo 2: Dodgear (Esquiva de Skillshots)
 * Escalado progresivo segundo a segundo durante los 60s de partida:
 * - Más proyectiles simultáneos, mayor velocidad, pausas más cortas y patrones cruzados.
 * - A partir de los 30–40s la intensidad se vuelve muy exigente.
 * - 100% clic derecho fluido, sin shadowBlur ni gradientes por frame.
 */

import {
  COLORS,
  drawArenaFloor,
  drawBottomHud,
  drawChampionUnit,
  drawTopBadges,
} from "/hud.js?v=4";

const DIFFICULTIES = {
  normal: {
    label: "Fácil",
    spawnStart: 1.25,
    spawnEnd: 0.34,
    speedBase: 0.9,
    fanBase: 3,
    crossStartSec: 22,
  },
  soloq: {
    label: "Normal",
    spawnStart: 1.05,
    spawnEnd: 0.25,
    speedBase: 1.02,
    fanBase: 4,
    crossStartSec: 16,
  },
  challenger: {
    label: "Retador",
    spawnStart: 0.86,
    spawnEnd: 0.19,
    speedBase: 1.14,
    fanBase: 5,
    crossStartSec: 12,
  },
};

const SESSION_DURATION = 60;

export class DodgeMode {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.width;
    this.h = ctx.height;
    this.cfg = DIFFICULTIES[ctx.difficulty] || DIFFICULTIES.soloq;

    this.elapsed = 0;
    this.timeLeft = SESSION_DURATION;

    this.player = {
      x: this.w / 2,
      y: this.h * 0.48,
      radius: 21,
      speed: 312,
      hp: 300,
      maxHp: 300,
      targetX: this.w / 2,
      targetY: this.h * 0.48,
      moving: false,
      invulnTimer: 0,
    };

    this.spawnTimer = 0.75;
    this.projectiles = [];
    this.beams = [];
    this.casters = [];

    // Métricas
    this.dodgedCount = 0;
    this.hitsTaken = 0;
    this.reactionSamples = [];
    this.activeThreats = [];
    this.gold = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.screenShake = 0;
    this.finished = false;
  }

  _clampArena(x, y) {
    return {
      x: Math.max(46, Math.min(this.w - 46, x)),
      y: Math.max(76, Math.min(this.h - 118, y)),
    };
  }

  _recordReaction() {
    const now = performance.now();
    for (const threat of this.activeThreats) {
      if (!threat.reacted) {
        const ms = now - threat.spawnTime;
        if (ms >= 70 && ms <= 1400) {
          this.reactionSamples.push(ms);
        }
        threat.reacted = true;
      }
    }
  }

  onMouseDown(button, x, y) {
    if (this.finished) return;
    if (button === 2) {
      const clamped = this._clampArena(x, y);
      this.player.targetX = clamped.x;
      this.player.targetY = clamped.y;
      this.player.moving = true;
      this._recordReaction();
      this.ctx.sound.playMoveClick(false);
      this.ctx.effects.addGroundClick(clamped.x, clamped.y, "move");
    }
  }

  _pickOriginFromSide(side) {
    if (side === 0) return { side, x: 26, y: 82 + Math.random() * (this.h - 210) };
    if (side === 1) return { side, x: this.w - 26, y: 82 + Math.random() * (this.h - 210) };
    if (side === 2) return { side, x: 64 + Math.random() * (this.w - 128), y: 56 };
    return { side, x: 64 + Math.random() * (this.w - 128), y: this.h - 116 };
  }

  _pickEdgeOrigin(excludeSide = -1) {
    const sides = [0, 1, 2, 3].filter((s) => s !== excludeSide);
    const side = sides[Math.floor(Math.random() * sides.length)];
    return this._pickOriginFromSide(side);
  }

  /** Factor de escalado continuo segundo a segundo (muy intenso entre 30s y 40s+) */
  _getIntensityState() {
    const t = this.elapsed;
    const progress = Math.min(1, t / SESSION_DURATION);
    // Aceleración pronunciada hacia los 30-40s
    const speedScale = this.cfg.speedBase * (1 + t * 0.0135 + (t > 28 ? (t - 28) * 0.008 : 0));
    const telegraphScale = Math.max(0.56, 1 - progress * 0.44);

    let phaseLabel = "Nv. 1";
    let phaseColor = COLORS.cyan;
    if (t >= 40) {
      phaseLabel = "Nv. 5 · CAOS";
      phaseColor = "#FF4655";
    } else if (t >= 30) {
      phaseLabel = "Nv. 4 · EXTREMO";
      phaseColor = "#FF8C32";
    } else if (t >= 20) {
      phaseLabel = "Nv. 3 · ALTA";
      phaseColor = "#F5C249";
    } else if (t >= 10) {
      phaseLabel = "Nv. 2 · MEDIA";
      phaseColor = "#2EE59D";
    }

    return { t, progress, speedScale, telegraphScale, phaseLabel, phaseColor };
  }

  _spawnSingleSkillshot(origin, speedScale, telegraphScale, forcedKind = null) {
    const leadSpread = Math.max(12, 42 - this.elapsed * 0.5);
    const leadX = this.player.x + (Math.random() - 0.5) * leadSpread;
    const leadY = this.player.y + (Math.random() - 0.5) * leadSpread;
    const angle = Math.atan2(leadY - origin.y, leadX - origin.x);

    const roll = Math.random();
    const kind =
      forcedKind ||
      (roll < 0.34 ? "ezreal_q" : roll < 0.6 ? "hook" : roll < 0.8 ? "lux_r" : "fan");

    if (kind === "ezreal_q") {
      this._registerCaster("Ezreal", origin.x, origin.y, 1.0);
      this.projectiles.push({
        kind: "ezreal_q",
        originX: origin.x,
        originY: origin.y,
        x: origin.x,
        y: origin.y,
        angle,
        speed: 630 * speedScale,
        radius: 10,
        length: 36,
        telegraph: Math.max(0.14, 0.24 * telegraphScale),
        age: 0,
        color: "#0AC8B9",
        closestDist: Infinity,
        hit: false,
      });
    } else if (kind === "hook") {
      const caster = Math.random() < 0.5 ? "Blitzcrank" : "Thresh";
      this._registerCaster(caster, origin.x, origin.y, 1.35);
      this.projectiles.push({
        kind: "hook",
        originX: origin.x,
        originY: origin.y,
        x: origin.x,
        y: origin.y,
        angle,
        speed: 470 * speedScale,
        radius: 17,
        length: 28,
        telegraph: Math.max(0.19, 0.33 * telegraphScale),
        age: 0,
        color: caster === "Blitzcrank" ? "#F5C249" : "#2EE59D",
        closestDist: Infinity,
        hit: false,
      });
    } else if (kind === "lux_r") {
      this._registerCaster("Lux", origin.x, origin.y, 1.45);
      this.beams.push({
        x: origin.x,
        y: origin.y,
        angle,
        width: 50,
        chargeDuration: Math.max(0.46, 0.88 * telegraphScale),
        fireDuration: 0.22,
        age: 0,
        didHit: false,
        didScoreDodge: false,
      });
    } else {
      const caster = Math.random() < 0.5 ? "Ahri" : "Morgana";
      this._registerCaster(caster, origin.x, origin.y, 1.2);
      const extraFan = this.elapsed >= 34 ? 2 : this.elapsed >= 20 ? 1 : 0;
      const count = Math.min(7, this.cfg.fanBase + extraFan);
      const spread = 0.52 + extraFan * 0.08;
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : -spread / 2 + (spread * i) / (count - 1);
        this.projectiles.push({
          kind: "fan",
          originX: origin.x,
          originY: origin.y,
          x: origin.x,
          y: origin.y,
          angle: angle + offset,
          speed: 420 * speedScale,
          radius: 11.5,
          length: 22,
          telegraph: Math.max(0.2, 0.34 * telegraphScale),
          age: 0,
          color: caster === "Ahri" ? "#FF75B5" : "#B37BFF",
          closestDist: Infinity,
          hit: false,
        });
      }
    }
  }

  _spawnWave() {
    const { t, speedScale, telegraphScale } = this._getIntensityState();
    this.activeThreats.push({
      spawnTime: performance.now(),
      reacted: false,
      expiresAt: performance.now() + 1700,
    });

    const firstOrigin = this._pickEdgeOrigin();
    this._spawnSingleSkillshot(firstOrigin, speedScale, telegraphScale);

    // Patrón cruzado desde borde perpendicular/opuesto a medida que avanza el reloj
    if (t >= this.cfg.crossStartSec) {
      const crossChance = Math.min(0.85, 0.32 + (t - this.cfg.crossStartSec) * 0.025);
      if (Math.random() < crossChance) {
        const perpSide = firstOrigin.side < 2 ? (Math.random() < 0.5 ? 2 : 3) : Math.random() < 0.5 ? 0 : 1;
        const secondOrigin = this._pickOriginFromSide(perpSide);
        const secondKind = Math.random() < 0.55 ? "ezreal_q" : "hook";
        this._spawnSingleSkillshot(secondOrigin, speedScale * 0.98, telegraphScale, secondKind);
      }
    }

    // Desde los 30-35s en adelante, ráfagas triples cruzadas que exigen reflejos rápidos
    if (t >= 30) {
      const tripleChance = Math.min(0.65, 0.22 + (t - 30) * 0.022);
      if (Math.random() < tripleChance) {
        const oppSide = firstOrigin.side === 0 ? 1 : firstOrigin.side === 1 ? 0 : firstOrigin.side === 2 ? 3 : 2;
        const thirdOrigin = this._pickOriginFromSide(oppSide);
        const thirdKind = Math.random() < 0.45 ? "lux_r" : "ezreal_q";
        this._spawnSingleSkillshot(thirdOrigin, speedScale, telegraphScale, thirdKind);
      }
    }
  }

  _registerCaster(champId, x, y, duration) {
    this.casters.push({
      champId,
      x: Math.max(28, Math.min(this.w - 28, x)),
      y: Math.max(60, Math.min(this.h - 120, y)),
      age: 0,
      duration,
    });
  }

  _damagePlayer(sourceLabel) {
    if (this.player.invulnTimer > 0) return;
    this.player.hp = Math.max(0, this.player.hp - 100);
    this.player.invulnTimer = 0.85;
    this.hitsTaken += 1;
    this.streak = 0;
    this.screenShake = 8;

    this.ctx.sound.playDamageTaken();
    this.ctx.effects.triggerEdgeFlash(0.9);
    this.ctx.effects.addParticles(this.player.x, this.player.y, 16, {
      color: "#FF4655",
      speedMin: 70,
      speedMax: 210,
    });
    this.ctx.effects.addFloatingText(this.player.x, this.player.y - 36, `Fallo · ${sourceLabel}`, {
      color: "#FF4655",
      size: 15,
    });
  }

  _pointToRayDistance(px, py, ox, oy, angle) {
    const dx = px - ox;
    const dy = py - oy;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const proj = dx * cos + dy * sin;
    if (proj < 0) return Infinity;
    return Math.abs(-dx * sin + dy * cos);
  }

  update(dt) {
    if (this.finished) return;

    this.elapsed += dt;
    this.timeLeft = Math.max(0, SESSION_DURATION - this.elapsed);
    if (this.player.invulnTimer > 0) this.player.invulnTimer -= dt;
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 26);

    const now = performance.now();
    this.activeThreats = this.activeThreats.filter((t) => now < t.expiresAt);

    if (this.player.moving) {
      const dx = this.player.targetX - this.player.x;
      const dy = this.player.targetY - this.player.y;
      const dist = Math.hypot(dx, dy);
      const step = this.player.speed * dt;
      if (dist <= step) {
        this.player.x = this.player.targetX;
        this.player.y = this.player.targetY;
        this.player.moving = false;
      } else {
        this.player.x += (dx / dist) * step;
        this.player.y += (dy / dist) * step;
      }
    }

    // Spawner con intervalo decreciente segundo a segundo
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this._spawnWave();
      const ramp = Math.min(1, Math.pow(this.elapsed / 44, 1.15));
      const baseInterval = this.cfg.spawnStart - (this.cfg.spawnStart - this.cfg.spawnEnd) * ramp;
      this.spawnTimer = baseInterval * (0.84 + Math.random() * 0.3);
    }

    this.casters = this.casters.filter((c) => {
      c.age += dt;
      return c.age < c.duration;
    });

    this.projectiles = this.projectiles.filter((p) => {
      p.age += dt;
      if (p.age < p.telegraph) return true;

      p.x += Math.cos(p.angle) * p.speed * dt;
      p.y += Math.sin(p.angle) * p.speed * dt;

      const dist = Math.hypot(this.player.x - p.x, this.player.y - p.y);
      p.closestDist = Math.min(p.closestDist, dist);

      if (!p.hit && dist <= this.player.radius + p.radius - 3) {
        p.hit = true;
        this._damagePlayer(p.kind === "hook" ? "Gancho" : "Tiro de habilidad");
        return false;
      }

      const outOfBounds = p.x < -80 || p.x > this.w + 80 || p.y < -80 || p.y > this.h + 80;
      if (outOfBounds) {
        if (!p.hit) {
          this.dodgedCount += 1;
          this.gold += 12;
          this.streak += 1;
          this.bestStreak = Math.max(this.bestStreak, this.streak);
          if (p.closestDist < 62) {
            this.gold += 10;
            this.ctx.effects.addFloatingText(this.player.x, this.player.y - 38, "Hit · +100", {
              color: COLORS.cyan,
              size: 14,
              duration: 0.75,
            });
          }
          this.ctx.effects.addComboCallout(this.player.x, this.player.y - 58, this.streak);
        }
        return false;
      }
      return true;
    });

    this.beams = this.beams.filter((b) => {
      b.age += dt;
      const isFiring = b.age >= b.chargeDuration && b.age < b.chargeDuration + b.fireDuration;
      if (isFiring && !b.didHit) {
        const perp = this._pointToRayDistance(this.player.x, this.player.y, b.x, b.y, b.angle);
        if (perp <= b.width / 2 + this.player.radius - 5) {
          b.didHit = true;
          this._damagePlayer("R de Lux");
        }
      }
      if (b.age >= b.chargeDuration + b.fireDuration) {
        if (!b.didHit && !b.didScoreDodge) {
          b.didScoreDodge = true;
          this.dodgedCount += 1;
          this.gold += 25;
          this.streak += 1;
          this.bestStreak = Math.max(this.bestStreak, this.streak);
          this.ctx.effects.addFloatingText(this.player.x, this.player.y - 40, "Hit · +150", {
            color: "#FFE27A",
            size: 15,
            duration: 0.8,
          });
          this.ctx.effects.addComboCallout(this.player.x, this.player.y - 60, this.streak);
        }
        return false;
      }
      return true;
    });

    if (this.player.hp <= 0 || this.timeLeft <= 0) {
      this._finishSession();
    }
  }

  _finishSession() {
    if (this.finished) return;
    this.finished = true;

    const avgReactionMs = this.reactionSamples.length
      ? Math.round(
          this.reactionSamples.reduce((acc, v) => acc + v, 0) / this.reactionSamples.length
        )
      : 0;

    const survived = Number(this.elapsed.toFixed(1));
    const reactionBonus = avgReactionMs > 0 ? Math.max(0, 650 - avgReactionMs) * 2.2 : 0;
    const score = Math.max(
      0,
      Math.round(survived * 48 + this.dodgedCount * 55 + reactionBonus - this.hitsTaken * 320)
    );

    const grade =
      this.player.hp > 0 && this.hitsTaken === 0
        ? "S+"
        : survived >= 50
          ? "S"
          : survived >= 38
            ? "A"
            : survived >= 25
              ? "B"
              : "C";

    this.ctx.onFinish({
      score,
      grade,
      difficultyLabel: this.cfg.label,
      headline: this.player.hp > 0 ? "¡Victoria en el carril central!" : "Derrota",
      metrics: {
        survived_seconds: survived,
        dodged_count: this.dodgedCount,
        avg_reaction_ms: avgReactionMs,
        best_streak: this.bestStreak,
        hits_taken: this.hitsTaken,
      },
      displayMetrics: [
        { label: "Tiempo vivo", value: `${survived.toFixed(1)}s` },
        { label: "Esquivados", value: String(this.dodgedCount) },
        { label: "Reacción prom.", value: avgReactionMs ? `${avgReactionMs} ms` : "—" },
        { label: "Mejor Combo", value: `×${this.bestStreak}` },
        { label: "Fallos (golpes)", value: String(this.hitsTaken) },
        { label: "Oro ganado", value: `${this.gold}g` },
      ],
    });
  }

  _drawRiverBackdrop(ctx) {
    drawArenaFloor(ctx, this.w, this.h, "river");

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, this.h * 0.24);
    ctx.lineTo(this.w, this.h * 0.72);
    ctx.lineTo(this.w, this.h * 0.96);
    ctx.lineTo(0, this.h * 0.48);
    ctx.closePath();
    ctx.fillStyle = "rgba(10, 175, 195, 0.12)";
    ctx.fill();

    ctx.strokeStyle = "rgba(10, 200, 185, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const offset = ((this.elapsed * 36 + i * 230) % (this.w + 180)) - 90;
      const y = this.h * 0.34 + (offset / this.w) * (this.h * 0.44);
      ctx.moveTo(offset - 26, y - 6);
      ctx.lineTo(offset + 34, y + 10);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(200, 155, 60, 0.18)";
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 62, this.w - 72, this.h - 172);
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

    this._drawRiverBackdrop(ctx);
    this.ctx.effects.drawGround(ctx);

    for (const b of this.beams) {
      const endX = b.x + Math.cos(b.angle) * 1400;
      const endY = b.y + Math.sin(b.angle) * 1400;
      ctx.save();
      if (b.age < b.chargeDuration) {
        const ratio = b.age / b.chargeDuration;
        ctx.strokeStyle = `rgba(255, 70, 85, ${0.16 + ratio * 0.24})`;
        ctx.lineWidth = b.width;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 226, 122, ${0.45 + ratio * 0.55})`;
        ctx.lineWidth = 2 + ratio * 5;
        ctx.stroke();
      } else {
        ctx.strokeStyle = "#FFE27A";
        ctx.lineWidth = b.width;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = b.width * 0.46;
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const p of this.projectiles) {
      ctx.save();
      if (p.age < p.telegraph) {
        const endX = p.originX + Math.cos(p.angle) * 900;
        const endY = p.originY + Math.sin(p.angle) * 900;
        ctx.strokeStyle = "rgba(255, 70, 85, 0.2)";
        ctx.lineWidth = p.radius * 2;
        ctx.beginPath();
        ctx.moveTo(p.originX, p.originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.originX, p.originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      } else {
        if (p.kind === "hook") {
          ctx.strokeStyle = "rgba(245, 194, 73, 0.58)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(p.originX, p.originY);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }

        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.roundRect(-p.length * 0.65, -p.radius, p.length, p.radius * 2, p.radius);
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(p.length * 0.12, 0, p.radius * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const c of this.casters) {
      const alpha = Math.min(1, (c.duration - c.age) * 2.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawChampionUnit(ctx, {
        x: c.x,
        y: c.y,
        radius: 19,
        image: this.ctx.getImage(`champ:${c.champId}`),
        fallbackText: c.champId,
        borderColor: "#FF4655",
        showHpBar: false,
      });
      ctx.restore();
    }

    const blinkHide = this.player.invulnTimer > 0 && Math.floor(this.player.invulnTimer * 16) % 2 === 0;
    if (!blinkHide) {
      drawChampionUnit(ctx, {
        x: this.player.x,
        y: this.player.y,
        radius: this.player.radius,
        image: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
        fallbackText: this.ctx.champion.name,
        borderColor: COLORS.cyan,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        hpColor: COLORS.hpAlly,
        showRange: false,
      });
    }

    this.ctx.effects.drawOverlay(ctx);

    const avgMs = this.reactionSamples.length
      ? `${Math.round(
          this.reactionSamples.reduce((a, b) => a + b, 0) / this.reactionSamples.length
        )} ms`
      : "—";
    const { phaseLabel, phaseColor } = this._getIntensityState();

    drawTopBadges(
      ctx,
      this.w,
      [
        { label: "Supervivencia", value: `${this.timeLeft.toFixed(1)}s`, color: COLORS.goldBright },
        { label: "Esquivados", value: this.dodgedCount, color: COLORS.cyan },
        { label: "Reacción", value: avgMs, color: "#FFE27A" },
      ],
      [
        { label: "Intensidad", value: phaseLabel, color: phaseColor },
        { label: "Combo", value: `×${this.streak}`, color: "#2EE59D" },
      ]
    );

    drawBottomHud(ctx, this.w, this.h, {
      championName: this.ctx.champion.name,
      championImage: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
      level: 14,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      resourceRatio: 1,
      resourceColor: COLORS.cyan,
      attackSpeed: 1.45,
      gold: this.gold,
      streak: this.streak,
      showSmite: false,
      itemImages: ["berserkers", "infinity_edge"].map((k) => this.ctx.getImage(`item:${k}`)),
    });

    this.ctx.effects.drawEdgeFlash(ctx, this.w, this.h);
    ctx.restore();
  }
}
