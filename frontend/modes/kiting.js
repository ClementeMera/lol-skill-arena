/**
 * Mode 1: Kiting & Orb-Walking Arena
 * Clean, instant champion state machine:
 * - Right-click ground: immediate movement (cancels post-attack backswing with 0 penalty)
 * - Key A (Attack Move Click, instant by default): fires immediately if in range,
 *   or walks into range and fires the exact frame it can. Right-click on enemy also attacks.
 * - Wind-up = 20% of attack interval for crisp, natural ADC orb-walking.
 * - Zero shadowBlur, zero per-frame gradients, native OS cursor.
 */

import {
  COLORS,
  drawArenaFloor,
  drawBottomHud,
  drawChampionUnit,
  drawTopBadges,
} from "/hud.js";

const DIFFICULTIES = {
  early: {
    label: "Fácil · Early (1.15 VA)",
    attackSpeed: 1.15,
    ad: 88,
    critChance: 0.2,
    enemySpeed: 208,
    enemyHp: 1400,
    level: 6,
    items: ["dorans_blade", "recurve_bow"],
  },
  mid: {
    label: "Normal · Mid (1.75 VA)",
    attackSpeed: 1.75,
    ad: 148,
    critChance: 0.45,
    enemySpeed: 232,
    enemyHp: 2100,
    level: 11,
    items: ["berserkers", "recurve_bow", "kraken_slayer"],
  },
  late: {
    label: "Difícil · Late (2.40 VA)",
    attackSpeed: 2.4,
    ad: 235,
    critChance: 0.75,
    enemySpeed: 252,
    enemyHp: 3000,
    level: 18,
    items: ["berserkers", "kraken_slayer", "infinity_edge"],
  },
};

const SESSION_DURATION = 45;

export class KitingMode {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.width;
    this.h = ctx.height;
    this.cfg = DIFFICULTIES[ctx.difficulty] || DIFFICULTIES.mid;

    this.timeLeft = SESSION_DURATION;
    this.elapsed = 0;

    // Exact 20% wind-up ratio for fair, natural ADC feel
    this.attackInterval = 1 / this.cfg.attackSpeed;
    this.windupDuration = this.attackInterval * 0.2;

    this.player = {
      x: this.w * 0.28,
      y: this.h * 0.46,
      radius: 23,
      speed: 288, // Faster than Darius across all difficulties so good kiting maintains space
      hp: 600,
      maxHp: 600,
      attackRange: 275,
      targetX: this.w * 0.28,
      targetY: this.h * 0.46,
      state: "idle", // 'idle' | 'moving' | 'attack_chase' | 'winding_up'
      attackCooldown: 0,
      windupTimer: 0,
      invulnTimer: 0,
    };

    this.enemy = {
      x: this.w * 0.74,
      y: this.h * 0.46,
      radius: 27,
      speed: this.cfg.enemySpeed,
      hp: this.cfg.enemyHp,
      maxHp: this.cfg.enemyHp,
      meleeRange: 62,
      swingCd: 0.65,
      kills: 0,
    };

    this.projectiles = [];
    this.attackPrimed = false;

    // Metrics
    this.completedAutos = 0;
    this.canceledAutos = 0;
    this.idleAttackTime = 0;
    this.misclicks = 0;
    this.totalDamage = 0;
    this.hitsTaken = 0;
    this.gold = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.screenShake = 0;
    this.finished = false;
  }

  _dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  _clampArena(x, y, margin = 34) {
    return {
      x: Math.max(margin, Math.min(this.w - margin, x)),
      y: Math.max(margin + 34, Math.min(this.h - 114, y)),
    };
  }

  _isOverEnemy(x, y, pad = 14) {
    return this._dist(x, y, this.enemy.x, this.enemy.y) <= this.enemy.radius + pad;
  }

  _updateCursor(x, y) {
    const useCrosshair = this.attackPrimed || this._isOverEnemy(x, y, 8);
    this.ctx.setCursor(useCrosshair ? "crosshair" : "default");
  }

  /** Right-click ground: move immediately; penalize only if wind-up hasn't fired yet */
  _commandMove(x, y) {
    const clamped = this._clampArena(x, y);
    this.attackPrimed = false;

    if (this.player.state === "winding_up") {
      this.player.windupTimer = 0;
      this.canceledAutos += 1;
      this.streak = 0;
      this.ctx.sound.playAutoCanceled();
      this.ctx.effects.triggerEdgeFlash(0.45);
      this.ctx.effects.addFloatingText(this.player.x, this.player.y - 44, "Fallo · Auto cancelado", {
        color: "#FF5A65",
        size: 14,
        duration: 0.85,
      });
    }

    // Contar fallo si hace clic derecho muy cerca de Darius sin acertarle
    const clickToEnemy = this._dist(x, y, this.enemy.x, this.enemy.y);
    if (clickToEnemy > this.enemy.radius + 14 && clickToEnemy < this.enemy.radius + 42) {
      this.misclicks += 1;
      this.ctx.effects.triggerEdgeFlash(0.3);
      this.ctx.effects.addFloatingText(x, y - 16, "Fallo", {
        color: "#F39C12",
        size: 13,
        duration: 0.7,
      });
    }

    this.player.targetX = clamped.x;
    this.player.targetY = clamped.y;
    this.player.state = "moving";

    this.ctx.sound.playMoveClick(false);
    this.ctx.effects.addGroundClick(clamped.x, clamped.y, "move");
    this._updateCursor(x, y);
  }

  /** Instant Attack Move Click (A) or right-click directly on enemy */
  _commandAttack(clickX, clickY) {
    const clamped = this._clampArena(clickX, clickY);
    this.attackPrimed = false;

    this.ctx.sound.playMoveClick(true);
    this.ctx.effects.addGroundClick(clamped.x, clamped.y, "attack");

    // Never interrupt an auto-attack that is already winding up
    if (this.player.state === "winding_up") {
      this._updateCursor(clickX, clickY);
      return;
    }

    const dist = this._dist(this.player.x, this.player.y, this.enemy.x, this.enemy.y);
    if (dist <= this.player.attackRange && this.player.attackCooldown <= 0) {
      this._beginWindup();
    } else {
      this.player.state = "attack_chase";
    }
    this._updateCursor(clickX, clickY);
  }

  _beginWindup() {
    this.player.state = "winding_up";
    this.player.windupTimer = 0;
  }

  _releaseProjectile() {
    this.player.windupTimer = 0;
    this.player.attackCooldown = Math.max(0.01, this.attackInterval - this.windupDuration);
    // Return to attack_chase so rapid A-clicks or standing auto-attacks flow smoothly;
    // any right-click immediately overrides to 'moving' with zero penalty.
    this.player.state = "attack_chase";

    const isCrit = Math.random() < this.cfg.critChance;
    const damage = Math.round(this.cfg.ad * (isCrit ? 1.75 : 1) * (0.95 + Math.random() * 0.1));

    this.completedAutos += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);

    this.ctx.sound.playAutoAttack();
    this.projectiles.push({
      x: this.player.x,
      y: this.player.y,
      speed: 1020,
      damage,
      isCrit,
      radius: isCrit ? 6 : 4.5,
    });
  }

  onMouseMove(x, y) {
    if (this.finished) return;
    this._updateCursor(x, y);
  }

  onKeyDown(key) {
    if (this.finished) return;
    const attackKey = (this.ctx.keybinds.attackMove || "a").toLowerCase();
    if (key === attackKey) {
      if (this.ctx.keybinds.quickAttackMove !== false) {
        // Instant Attack Move Click (default): fires immediately without second click
        this._commandAttack(this.ctx.mouse.x, this.ctx.mouse.y);
      } else {
        this.attackPrimed = true;
        this.ctx.setCursor("crosshair");
      }
    } else if (key === "escape") {
      this.attackPrimed = false;
      this._updateCursor(this.ctx.mouse.x, this.ctx.mouse.y);
    }
  }

  onMouseDown(button, x, y) {
    if (this.finished) return;
    if (button === 2) {
      if (this._isOverEnemy(x, y, 14)) {
        this._commandAttack(this.enemy.x, this.enemy.y);
      } else {
        this._commandMove(x, y);
      }
    } else if (button === 0) {
      if (this.attackPrimed || this._isOverEnemy(x, y, 10)) {
        this._commandAttack(x, y);
      } else {
        this.misclicks += 1;
        this.ctx.effects.triggerEdgeFlash(0.28);
        this.ctx.effects.addFloatingText(x, y - 14, "Fallo", {
          color: "#F39C12",
          size: 13,
          duration: 0.65,
        });
      }
    }
  }

  update(dt) {
    if (this.finished) return;

    this.elapsed += dt;
    this.timeLeft = Math.max(0, SESSION_DURATION - this.elapsed);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 26);
    if (this.player.invulnTimer > 0) this.player.invulnTimer -= dt;
    if (this.player.attackCooldown > 0) {
      this.player.attackCooldown = Math.max(0, this.player.attackCooldown - dt);
    }

    const distToEnemy = this._dist(this.player.x, this.player.y, this.enemy.x, this.enemy.y);

    // Track idle time when ready to attack while moving/idle in range
    if (
      this.player.state !== "winding_up" &&
      this.player.attackCooldown <= 0 &&
      distToEnemy <= this.player.attackRange
    ) {
      this.idleAttackTime += dt;
    }

    // Simple, predictable 4-branch state machine
    if (this.player.state === "winding_up") {
      this.player.windupTimer += dt;
      if (this.player.windupTimer >= this.windupDuration) {
        this._releaseProjectile();
      }
    } else if (this.player.state === "moving") {
      const dx = this.player.targetX - this.player.x;
      const dy = this.player.targetY - this.player.y;
      const dist = Math.hypot(dx, dy);
      const step = this.player.speed * dt;
      if (dist <= step) {
        this.player.x = this.player.targetX;
        this.player.y = this.player.targetY;
        this.player.state = "idle";
      } else {
        this.player.x += (dx / dist) * step;
        this.player.y += (dy / dist) * step;
      }
    } else if (this.player.state === "attack_chase") {
      if (distToEnemy <= this.player.attackRange) {
        if (this.player.attackCooldown <= 0) {
          this._beginWindup();
        }
      } else {
        // Walk into attack range, then fire immediately
        const dx = this.enemy.x - this.player.x;
        const dy = this.enemy.y - this.player.y;
        const step = this.player.speed * dt;
        const moveRatio = Math.min(1, step / distToEnemy);
        this.player.x += dx * moveRatio;
        this.player.y += dy * moveRatio;

        const newDist = this._dist(this.player.x, this.player.y, this.enemy.x, this.enemy.y);
        if (newDist <= this.player.attackRange && this.player.attackCooldown <= 0) {
          this._beginWindup();
        }
      }
    }

    // Enemy Darius relentless chase (slightly slower than player so good kiting maintains gap)
    const edx = this.player.x - this.enemy.x;
    const edy = this.player.y - this.enemy.y;
    const edist = Math.hypot(edx, edy);
    if (edist > this.enemy.meleeRange - 12) {
      this.enemy.x += (edx / edist) * this.enemy.speed * dt;
      this.enemy.y += (edy / edist) * this.enemy.speed * dt;
    }

    if (this.enemy.swingCd > 0) this.enemy.swingCd -= dt;
    if (edist <= this.enemy.meleeRange && this.enemy.swingCd <= 0) {
      this.enemy.swingCd = 0.95;
      this.player.hp = Math.max(0, this.player.hp - 120);
      this.player.invulnTimer = 0.4;
      this.hitsTaken += 1;
      this.streak = 0;
      this.screenShake = 7;
      this.ctx.sound.playDamageTaken();
      this.ctx.effects.triggerEdgeFlash(0.85);
      this.ctx.effects.addParticles(this.player.x, this.player.y, 12, {
        color: "#FF4655",
        speedMin: 60,
        speedMax: 180,
      });
      this.ctx.effects.addFloatingText(this.player.x, this.player.y - 36, "Fallo · -120", {
        color: "#FF4655",
        size: 16,
      });
    }

    // Projectiles
    this.projectiles = this.projectiles.filter((proj) => {
      const pdx = this.enemy.x - proj.x;
      const pdy = this.enemy.y - proj.y;
      const pdist = Math.hypot(pdx, pdy);
      const step = proj.speed * dt;
      if (pdist <= step + this.enemy.radius * 0.7) {
        this._onProjectileHit(proj);
        return false;
      }
      proj.x += (pdx / pdist) * step;
      proj.y += (pdy / pdist) * step;
      return true;
    });

    if (this.player.hp <= 0 || this.timeLeft <= 0) {
      this._finishSession();
    }
  }

  _onProjectileHit(proj) {
    this.totalDamage += proj.damage;
    this.enemy.hp -= proj.damage;
    this.gold += proj.isCrit ? 12 : 8;

    this.ctx.sound.playAutoHit(proj.isCrit);
    this.ctx.effects.addParticles(this.enemy.x, this.enemy.y, proj.isCrit ? 12 : 7, {
      color: proj.isCrit ? COLORS.critOrange : "#F0E6D2",
      speedMin: 50,
      speedMax: proj.isCrit ? 200 : 130,
    });
    this.ctx.effects.addFloatingText(
      this.enemy.x + (Math.random() - 0.5) * 24,
      this.enemy.y - 28,
      proj.isCrit ? `Hit ${proj.damage}!` : `Hit ${proj.damage}`,
      {
        color: proj.isCrit ? COLORS.critOrange : "#F0E6D2",
        size: proj.isCrit ? 19 : 15,
      }
    );
    this.ctx.effects.addComboCallout(this.player.x, this.player.y - 54, this.streak);

    if (this.enemy.hp <= 0) {
      this.enemy.kills += 1;
      this.gold += 300;
      this.ctx.effects.addFloatingText(this.enemy.x, this.enemy.y - 50, "+300g · ¡Baja!", {
        color: "#F5C249",
        size: 17,
        duration: 1.15,
      });
      this.ctx.effects.addParticles(this.enemy.x, this.enemy.y, 18, {
        color: "#F5C249",
        speedMin: 70,
        speedMax: 220,
      });
      this.enemy.hp = this.enemy.maxHp;
      this.enemy.x = this.player.x < this.w / 2 ? this.w - 110 : 110;
      this.enemy.y = this.player.y < this.h / 2 ? this.h - 190 : 130;
    }
  }

  _finishSession() {
    if (this.finished) return;
    this.finished = true;

    const durationPlayed = Math.max(1, this.elapsed);
    const theoreticalMaxAutos = durationPlayed * this.cfg.attackSpeed;
    const effectiveDpsPct = Math.min(100, (this.completedAutos / theoreticalMaxAutos) * 100);

    const rawScore =
      effectiveDpsPct * 32 +
      this.completedAutos * 22 +
      this.enemy.kills * 220 -
      this.canceledAutos * 110 -
      this.misclicks * 40 -
      this.hitsTaken * 160;
    const score = Math.max(0, Math.round(rawScore));

    const grade =
      effectiveDpsPct >= 82 && this.canceledAutos <= 2 && this.hitsTaken === 0
        ? "S+"
        : effectiveDpsPct >= 72
          ? "S"
          : effectiveDpsPct >= 58
            ? "A"
            : effectiveDpsPct >= 42
              ? "B"
              : "C";

    this.ctx.onFinish({
      score,
      grade,
      difficultyLabel: this.cfg.label,
      headline: this.player.hp <= 0 ? "Derrota" : "Entrenamiento de Kittear completado",
      metrics: {
        effective_dps_pct: Number(effectiveDpsPct.toFixed(1)),
        completed_autos: this.completedAutos,
        canceled_autos: this.canceledAutos,
        idle_attack_seconds: Number(this.idleAttackTime.toFixed(2)),
        misclicks: this.misclicks,
        hits_taken: this.hitsTaken,
        total_damage: this.totalDamage,
      },
      displayMetrics: [
        { label: "DPS efectivo", value: `${effectiveDpsPct.toFixed(1)}%` },
        { label: "Autos acertados", value: String(this.completedAutos) },
        { label: "Autos cancelados", value: String(this.canceledAutos) },
        { label: "Tiempo muerto", value: `${this.idleAttackTime.toFixed(2)}s` },
        { label: "Fallos", value: String(this.misclicks) },
        { label: "Daño total", value: this.totalDamage.toLocaleString("es-AR") },
      ],
    });
  }

  render(ctx) {
    ctx.save();
    if (this.screenShake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * this.screenShake,
        (Math.random() - 0.5) * this.screenShake
      );
    }

    drawArenaFloor(ctx, this.w, this.h, "hextech");

    // Subtle center arena ring
    ctx.beginPath();
    ctx.arc(this.w / 2, this.h / 2 - 20, 210, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(200, 155, 60, 0.14)";
    ctx.lineWidth = 2;
    ctx.stroke();

    this.ctx.effects.drawGround(ctx);

    // Enemy melee danger circle
    ctx.beginPath();
    ctx.arc(this.enemy.x, this.enemy.y, this.enemy.meleeRange, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(231, 76, 60, 0.3)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Projectiles (flat crisp circles, zero shadowBlur)
    for (const proj of this.projectiles) {
      ctx.fillStyle = proj.isCrit ? COLORS.critOrange : "#FFF2B2";
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy Darius
    drawChampionUnit(ctx, {
      x: this.enemy.x,
      y: this.enemy.y,
      radius: this.enemy.radius,
      image: this.ctx.getImage("champ:Darius"),
      fallbackText: "DA",
      fallbackColor: "#4A161E",
      borderColor: "#E74C3C",
      hp: this.enemy.hp,
      maxHp: this.enemy.maxHp,
      hpColor: COLORS.hpEnemy,
      label: "Darius",
    });

    // Player ADC with 20% wind-up progress bar
    const isWindingUp = this.player.state === "winding_up";
    const windupProgress = isWindingUp ? this.player.windupTimer / this.windupDuration : 0;
    drawChampionUnit(ctx, {
      x: this.player.x,
      y: this.player.y,
      radius: this.player.radius,
      image: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
      fallbackText: this.ctx.champion.name,
      borderColor: this.player.invulnTimer > 0 ? "#FF4655" : COLORS.cyan,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      hpColor: COLORS.hpAlly,
      showRange: true,
      rangeRadius: this.player.attackRange,
      rangeActive: this.attackPrimed,
      windupActive: isWindingUp,
      windupProgress,
      windupReady: windupProgress >= 0.85,
    });

    this.ctx.effects.drawOverlay(ctx);

    const liveEff =
      this.elapsed > 0.5
        ? Math.min(100, (this.completedAutos / (this.elapsed * this.cfg.attackSpeed)) * 100)
        : 0;
    drawTopBadges(
      ctx,
      this.w,
      [
        { label: "Tiempo", value: `${this.timeLeft.toFixed(1)}s`, color: COLORS.goldBright },
        { label: "DPS Efectivo", value: `${liveEff.toFixed(0)}%`, color: COLORS.cyan },
        {
          label: "Cancelados",
          value: this.canceledAutos,
          color: this.canceledAutos > 0 ? "#FF5A65" : "#2EE59D",
        },
      ],
      [
        { label: "Autos", value: this.completedAutos, color: COLORS.goldBright },
        { label: "Tiempo Muerto", value: `${this.idleAttackTime.toFixed(1)}s`, color: "#F5C249" },
      ]
    );

    const cdRatio = 1 - Math.min(1, this.player.attackCooldown / this.attackInterval);
    drawBottomHud(ctx, this.w, this.h, {
      championName: this.ctx.champion.name,
      championImage: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
      level: this.cfg.level,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      resourceRatio: cdRatio,
      resourceColor: cdRatio >= 0.99 ? "#2EE59D" : "#F5B841",
      attackSpeed: this.cfg.attackSpeed,
      gold: this.gold,
      streak: this.streak,
      showSmite: false,
      itemImages: this.cfg.items.map((k) => this.ctx.getImage(`item:${k}`)),
    });

    this.ctx.effects.drawEdgeFlash(ctx, this.w, this.h);
    ctx.restore();
  }
}
