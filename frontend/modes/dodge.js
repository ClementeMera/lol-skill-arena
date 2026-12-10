/**
 * Mode 2: Skillshot Dodge & Reaction
 * 100% pure right-click movement dodging in a river/midlane arena.
 * Zero shadowBlur, zero per-frame gradients, zero custom cursor.
 */

import {
  COLORS,
  drawArenaFloor,
  drawBottomHud,
  drawChampionUnit,
  drawTopBadges,
} from "/hud.js";

const DIFFICULTIES = {
  normal: {
    label: "Fácil",
    spawnBase: 1.32,
    spawnMin: 0.62,
    speedMult: 0.9,
    fanCount: 3,
  },
  soloq: {
    label: "Normal",
    spawnBase: 1.04,
    spawnMin: 0.46,
    speedMult: 1.05,
    fanCount: 4,
  },
  challenger: {
    label: "Retador",
    spawnBase: 0.82,
    spawnMin: 0.35,
    speedMult: 1.22,
    fanCount: 5,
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
      speed: 305,
      hp: 300,
      maxHp: 300,
      targetX: this.w / 2,
      targetY: this.h * 0.48,
      moving: false,
      invulnTimer: 0,
    };

    this.spawnTimer = 0.85;
    this.projectiles = [];
    this.beams = [];
    this.casters = [];

    // Metrics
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
        if (ms >= 75 && ms <= 1400) {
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

  _pickEdgeOrigin() {
    const side = Math.floor(Math.random() * 4);
    if (side === 0) return { x: 26, y: 80 + Math.random() * (this.h - 210) };
    if (side === 1) return { x: this.w - 26, y: 80 + Math.random() * (this.h - 210) };
    if (side === 2) return { x: 60 + Math.random() * (this.w - 120), y: 54 };
    return { x: 60 + Math.random() * (this.w - 120), y: this.h - 115 };
  }

  _spawnSkillshot() {
    const origin = this._pickEdgeOrigin();
    const leadX = this.player.x + (Math.random() - 0.5) * 42;
    const leadY = this.player.y + (Math.random() - 0.5) * 42;
    const angle = Math.atan2(leadY - origin.y, leadX - origin.x);

    const roll = Math.random();
    const speedMult = this.cfg.speedMult * (1 + this.elapsed * 0.005);
    this.activeThreats.push({
      spawnTime: performance.now(),
      reacted: false,
      expiresAt: performance.now() + 1800,
    });

    if (roll < 0.34) {
      this._registerCaster("Ezreal", origin.x, origin.y, 1.1);
      this.projectiles.push({
        kind: "ezreal_q",
        originX: origin.x,
        originY: origin.y,
        x: origin.x,
        y: origin.y,
        angle,
        speed: 640 * speedMult,
        radius: 10,
        length: 36,
        telegraph: 0.25,
        age: 0,
        color: "#0AC8B9",
        closestDist: Infinity,
        hit: false,
      });
    } else if (roll < 0.62) {
      const caster = Math.random() < 0.5 ? "Blitzcrank" : "Thresh";
      this._registerCaster(caster, origin.x, origin.y, 1.5);
      this.projectiles.push({
        kind: "hook",
        originX: origin.x,
        originY: origin.y,
        x: origin.x,
        y: origin.y,
        angle,
        speed: 480 * speedMult,
        radius: 17,
        length: 28,
        telegraph: 0.34,
        age: 0,
        color: caster === "Blitzcrank" ? "#F5C249" : "#2EE59D",
        closestDist: Infinity,
        hit: false,
      });
    } else if (roll < 0.8) {
      this._registerCaster("Lux", origin.x, origin.y, 1.6);
      this.beams.push({
        x: origin.x,
        y: origin.y,
        angle,
        width: 50,
        chargeDuration: Math.max(0.68, 0.92 / this.cfg.speedMult),
        fireDuration: 0.22,
        age: 0,
        didHit: false,
        didScoreDodge: false,
      });
    } else {
      const caster = Math.random() < 0.5 ? "Ahri" : "Morgana";
      this._registerCaster(caster, origin.x, origin.y, 1.3);
      const count = this.cfg.fanCount;
      const spread = 0.54;
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : -spread / 2 + (spread * i) / (count - 1);
        this.projectiles.push({
          kind: "fan",
          originX: origin.x,
          originY: origin.y,
          x: origin.x,
          y: origin.y,
          angle: angle + offset,
          speed: 435 * speedMult,
          radius: 12,
          length: 22,
          telegraph: 0.36,
          age: 0,
          color: caster === "Ahri" ? "#FF75B5" : "#B37BFF",
          closestDist: Infinity,
          hit: false,
        });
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
    this.player.invulnTimer = 0.9;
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

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this._spawnSkillshot();
      const progress = Math.min(1, this.elapsed / SESSION_DURATION);
      const interval = this.cfg.spawnBase - (this.cfg.spawnBase - this.cfg.spawnMin) * progress;
      this.spawnTimer = interval * (0.82 + Math.random() * 0.36);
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
      Math.round(survived * 42 + this.dodgedCount * 55 + reactionBonus - this.hitsTaken * 320)
    );

    const grade =
      this.player.hp > 0 && this.hitsTaken === 0
        ? "S+"
        : survived >= 52
          ? "S"
          : survived >= 40
            ? "A"
            : survived >= 25
              ? "B"
              : "C";

    this.ctx.onFinish({
      score,
      grade,
      difficultyLabel: this.cfg.label,
      headline: this.player.hp > 0 ? "¡Sobreviviste en el río!" : "Derrota",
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

    // Flat river channel + batched shimmer lines (zero gradients)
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
      const offset = ((this.elapsed * 32 + i * 230) % (this.w + 180)) - 90;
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

    // Draw Lux R beams (pure flat strokes, zero shadowBlur)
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

    // Draw projectiles & telegraphs (zero shadowBlur)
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

    // Enemy caster portraits along edges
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

    // Player champion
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

    drawTopBadges(
      ctx,
      this.w,
      [
        { label: "Supervivencia", value: `${this.timeLeft.toFixed(1)}s`, color: COLORS.goldBright },
        { label: "Esquivados", value: this.dodgedCount, color: COLORS.cyan },
        { label: "Reacción", value: avgMs, color: "#FFE27A" },
      ],
      [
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
