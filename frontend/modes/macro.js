/**
 * Mode 4: Last-Hit + Map Awareness Trainer
 * Center lane wave with minions losing HP to allied minions (last-hit with A or RMB)
 * PLUS a tactical bottom-right minimap where enemy junglers briefly appear (1.5s)
 * across 4 zones (keys 1-4 or click on minimap to trigger Danger Ping).
 */

import {
  COLORS,
  drawArenaFloor,
  drawBottomHud,
  drawChampionUnit,
  drawTopBadges,
} from "/hud.js?v=4";

const DIFFICULTIES = {
  oro: {
    label: "Fácil (Oro)",
    gankMinInterval: 5.5,
    gankMaxInterval: 7.4,
    allyDpsMult: 0.9,
  },
  diamante: {
    label: "Difícil (Diamante)",
    gankMinInterval: 4.1,
    gankMaxInterval: 5.8,
    allyDpsMult: 1.08,
  },
  challenger: {
    label: "Retador",
    gankMinInterval: 3.0,
    gankMaxInterval: 4.5,
    allyDpsMult: 1.25,
  },
};

const SESSION_DURATION = 60;
const GANK_VISIBLE_DURATION = 1.5;

const JUNGLERS = [
  { id: "LeeSin", name: "Lee Sin" },
  { id: "Khazix", name: "Kha'Zix" },
  { id: "Vi", name: "Vi" },
  { id: "Kayn", name: "Kayn" },
  { id: "Elise", name: "Elise" },
  { id: "Nidalee", name: "Nidalee" },
];

export class MacroMode {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.width;
    this.h = ctx.height;
    this.cfg = DIFFICULTIES[ctx.difficulty] || DIFFICULTIES.diamante;

    this.elapsed = 0;
    this.timeLeft = SESSION_DURATION;

    // Bottom-right tactical minimap geometry
    this.minimap = {
      size: 214,
      x: this.w - 230,
      y: this.h - 228,
    };

    this.zones = [
      { key: "1", name: "Río Top", rx: 0.28, ry: 0.26 },
      { key: "2", name: "Arbusto Mid", rx: 0.48, ry: 0.5 },
      { key: "3", name: "Río Bot", rx: 0.72, ry: 0.74 },
      { key: "4", name: "Jungla propia", rx: 0.27, ry: 0.74 },
    ];

    this.player = {
      x: 220,
      y: 330,
      radius: 22,
      speed: 265,
      ad: 78,
      attackSpeed: 1.18,
      attackRange: 300,
      attackCd: 0,
      targetX: 220,
      targetY: 330,
      moving: false,
      queuedMinionId: null,
    };

    this.attackPrimed = false;
    this.nextMinionId = 1;
    this.minions = [];
    this.projectiles = [];
    this.waveNumber = 0;

    // Map Awareness state
    this.activeGank = null;
    this.gankSpawnTimer = 2.6;

    // Metrics
    this.csSecured = 0;
    this.csMissed = 0;
    this.ganksDetected = 0;
    this.ganksMissed = 0;
    this.mapReactionSamples = [];
    this.gold = 0;
    this.streak = 0;
    this.finished = false;

    this._spawnWave();
  }

  _spawnWave() {
    this.waveNumber += 1;
    this.minions = [];
    const baseY = 215;

    // 3 Melee minions in front + 3 Caster minions behind
    for (let i = 0; i < 3; i++) {
      this.minions.push({
        id: this.nextMinionId++,
        kind: "melee",
        x: 500 + (Math.random() - 0.5) * 32,
        y: baseY + i * 74 + (Math.random() - 0.5) * 16,
        radius: 17,
        hp: 250 + Math.floor(Math.random() * 60),
        maxHp: 310,
        gold: 21,
        allyDps: (24 + Math.random() * 24) * this.cfg.allyDpsMult,
        tickTimer: 0.25 + Math.random() * 0.4,
        alive: true,
      });
    }

    for (let i = 0; i < 3; i++) {
      this.minions.push({
        id: this.nextMinionId++,
        kind: "caster",
        x: 615 + (Math.random() - 0.5) * 34,
        y: baseY + i * 74 + (Math.random() - 0.5) * 16,
        radius: 15,
        hp: 175 + Math.floor(Math.random() * 45),
        maxHp: 220,
        gold: 14,
        allyDps: (16 + Math.random() * 20) * this.cfg.allyDpsMult,
        tickTimer: 0.35 + Math.random() * 0.5,
        alive: true,
      });
    }

    // Focus extra ally damage onto one minion right away so action starts quickly
    if (this.minions[0]) {
      this.minions[0].allyDps *= 1.55;
    }
  }

  _getZoneCanvasPos(zone) {
    return {
      x: this.minimap.x + this.minimap.size * zone.rx,
      y: this.minimap.y + this.minimap.size * zone.ry,
    };
  }

  _isInsideMinimap(x, y) {
    return (
      x >= this.minimap.x &&
      x <= this.minimap.x + this.minimap.size &&
      y >= this.minimap.y &&
      y <= this.minimap.y + this.minimap.size
    );
  }

  _findMinionAt(x, y, pad = 12) {
    let best = null;
    let bestDist = Infinity;
    for (const m of this.minions) {
      if (!m.alive) continue;
      const d = Math.hypot(x - m.x, y - m.y);
      if (d <= m.radius + pad && d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  _findBestAttackMoveMinion(x, y) {
    // Prefer closest alive minion to click point, tie-breaking by lowest HP
    let best = null;
    let bestScore = Infinity;
    for (const m of this.minions) {
      if (!m.alive) continue;
      const d = Math.hypot(x - m.x, y - m.y);
      const score = d + (m.hp <= this.player.ad ? -35 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  _tryAttackMinion(minion, clickX, clickY, isAttackMove) {
    if (!minion || !minion.alive) return;
    this.attackPrimed = false;
    this.ctx.sound.playMoveClick(isAttackMove);
    this.ctx.effects.addGroundClick(clickX, clickY, isAttackMove ? "attack" : "move");

    const dist = Math.hypot(minion.x - this.player.x, minion.y - this.player.y);
    if (dist <= this.player.attackRange && this.player.attackCd <= 0) {
      this._fireAtMinion(minion);
    } else {
      this.player.queuedMinionId = minion.id;
      this.player.targetX = minion.x;
      this.player.targetY = minion.y;
      this.player.moving = dist > this.player.attackRange;
    }
  }

  _fireAtMinion(minion) {
    this.player.attackCd = 1 / this.player.attackSpeed;
    this.player.queuedMinionId = null;
    this.player.moving = false;
    this.ctx.sound.playAutoAttack();
    this.projectiles.push({
      x: this.player.x,
      y: this.player.y,
      targetId: minion.id,
      speed: 960,
      damage: this.player.ad,
    });
  }

  _pingZone(zoneIndex) {
    const zone = this.zones[zoneIndex];
    if (!zone) return;
    const pos = this._getZoneCanvasPos(zone);
    this.ctx.sound.playDangerPing();
    this.ctx.effects.addDangerPing(pos.x, pos.y);

    if (this.activeGank && !this.activeGank.detected) {
      if (this.activeGank.zoneIndex === zoneIndex) {
        const reactionMs = Math.round(performance.now() - this.activeGank.spawnTime);
        this.activeGank.detected = true;
        this.ganksDetected += 1;
        this.mapReactionSamples.push(reactionMs);
        this.gold += 50;
        this.streak += 1;

        this.ctx.effects.addFloatingText(
          pos.x,
          pos.y - 22,
          `Hit · +100 (${reactionMs}ms)`,
          {
            color: "#2EE59D",
            size: 13,
            duration: 1.0,
          }
        );
        this.ctx.effects.addComboCallout(pos.x, pos.y - 42, this.streak);
        this.activeGank = null;
      } else {
        this.ctx.effects.triggerEdgeFlash(0.45);
        this.ctx.effects.addFloatingText(pos.x, pos.y - 18, "Fallo · Zona incorrecta", {
          color: "#F39C12",
          size: 12,
          duration: 0.75,
        });
      }
    }
  }

  onMouseMove(x, y) {
    if (this.finished) return;
    const overMinion = Boolean(this._findMinionAt(x, y, 8));
    const overMap = this._isInsideMinimap(x, y);
    this.ctx.setCursor(this.attackPrimed || overMinion || overMap ? "crosshair" : "default");
  }

  onKeyDown(key) {
    if (this.finished) return;
    if (["1", "2", "3", "4"].includes(key)) {
      this._pingZone(Number(key) - 1);
      return;
    }
    const attackKey = (this.ctx.keybinds.attackMove || "a").toLowerCase();
    if (key === attackKey) {
      if (this.ctx.keybinds.quickAttackMove !== false) {
        const m = this._findBestAttackMoveMinion(this.ctx.mouse.x, this.ctx.mouse.y);
        if (m) this._tryAttackMinion(m, this.ctx.mouse.x, this.ctx.mouse.y, true);
      } else {
        this.attackPrimed = true;
        this.ctx.setCursor("crosshair");
      }
    } else if (key === "escape") {
      this.attackPrimed = false;
      this.ctx.setCursor("default");
    }
  }

  onMouseDown(button, x, y) {
    if (this.finished) return;

    // Left-click on minimap alerts the nearest of the 4 tactical zones
    if (button === 0 && this._isInsideMinimap(x, y)) {
      let closestIdx = 0;
      let closestDist = Infinity;
      this.zones.forEach((z, idx) => {
        const p = this._getZoneCanvasPos(z);
        const d = Math.hypot(x - p.x, y - p.y);
        if (d < closestDist) {
          closestDist = d;
          closestIdx = idx;
        }
      });
      this._pingZone(closestIdx);
      return;
    }

    if (button === 2) {
      const hovered = this._findMinionAt(x, y, 10);
      if (hovered) {
        this._tryAttackMinion(hovered, hovered.x, hovered.y, false);
      } else {
        // Move in lane (stay outside minimap area)
        this.player.targetX = Math.max(46, Math.min(this.w - 255, x));
        this.player.targetY = Math.max(85, Math.min(this.h - 122, y));
        this.player.moving = true;
        this.player.queuedMinionId = null;
        this.attackPrimed = false;
        this.ctx.sound.playMoveClick(false);
        this.ctx.effects.addGroundClick(this.player.targetX, this.player.targetY, "move");
      }
    } else if (button === 0) {
      if (this.attackPrimed) {
        const target = this._findBestAttackMoveMinion(x, y);
        if (target) this._tryAttackMinion(target, x, y, true);
      } else {
        const hovered = this._findMinionAt(x, y, 10);
        if (hovered) this._tryAttackMinion(hovered, x, y, true);
      }
    }
  }

  _spawnGank() {
    const zoneIndex = Math.floor(Math.random() * this.zones.length);
    const jungler = JUNGLERS[Math.floor(Math.random() * JUNGLERS.length)];
    this.activeGank = {
      zoneIndex,
      jungler,
      age: 0,
      duration: GANK_VISIBLE_DURATION,
      spawnTime: performance.now(),
      detected: false,
    };
  }

  update(dt) {
    if (this.finished) return;

    this.elapsed += dt;
    this.timeLeft = Math.max(0, SESSION_DURATION - this.elapsed);
    if (this.player.attackCd > 0) this.player.attackCd = Math.max(0, this.player.attackCd - dt);

    // Queued attack on minion
    if (this.player.queuedMinionId !== null) {
      const target = this.minions.find((m) => m.id === this.player.queuedMinionId && m.alive);
      if (!target) {
        this.player.queuedMinionId = null;
      } else {
        const d = Math.hypot(target.x - this.player.x, target.y - this.player.y);
        if (d <= this.player.attackRange && this.player.attackCd <= 0) {
          this._fireAtMinion(target);
        } else if (d > this.player.attackRange) {
          this.player.targetX = target.x;
          this.player.targetY = target.y;
          this.player.moving = true;
        }
      }
    }

    // Player movement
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

    // Update projectiles hitting minions
    this.projectiles = this.projectiles.filter((p) => {
      const target = this.minions.find((m) => m.id === p.targetId && m.alive);
      if (!target) return false;
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (dist <= step + target.radius * 0.6) {
        target.hp -= p.damage;
        if (target.hp <= 0) {
          target.alive = false;
          this.csSecured += 1;
          this.gold += target.gold;
          this.streak += 1;
          this.ctx.sound.playLastHit();
          this.ctx.effects.addParticles(target.x, target.y, 12, {
            color: "#F5C249",
            speedMin: 40,
            speedMax: 150,
          });
          this.ctx.effects.addFloatingText(target.x, target.y - 24, `Hit · +${target.gold}g`, {
            color: "#F5C249",
            size: 16,
            duration: 0.95,
          });
          this.ctx.effects.addComboCallout(this.player.x, this.player.y - 48, this.streak);
        } else {
          this.ctx.sound.playAutoHit(false);
          this.ctx.effects.addFloatingText(target.x, target.y - 20, `-${p.damage}`, {
            color: "#F0E6D2",
            size: 13,
            duration: 0.55,
          });
        }
        return false;
      }
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      return true;
    });

    // Ongoing allied minion damage to enemy minions
    let aliveCount = 0;
    for (const m of this.minions) {
      if (!m.alive) continue;
      aliveCount += 1;
      m.tickTimer -= dt;
      if (m.tickTimer <= 0) {
        m.tickTimer = 0.28 + Math.random() * 0.36;
        const dmg = Math.round(m.allyDps * m.tickTimer * (0.7 + Math.random() * 0.7));
        m.hp -= dmg;
        if (m.hp <= 0) {
          m.alive = false;
          this.csMissed += 1;
          this.streak = 0;
          this.ctx.effects.triggerEdgeFlash(0.32);
          this.ctx.effects.addFloatingText(m.x, m.y - 18, "Fallo · CS perdido", {
            color: "#FF7B85",
            size: 11,
            duration: 0.75,
          });
        }
      }
    }

    if (aliveCount === 0) {
      this._spawnWave();
    }

    // Minimap Jungler Spotting logic
    if (this.activeGank) {
      this.activeGank.age += dt;
      if (this.activeGank.age >= this.activeGank.duration) {
        const pos = this._getZoneCanvasPos(this.zones[this.activeGank.zoneIndex]);
        this.ganksMissed += 1;
        this.streak = 0;
        this.ctx.effects.triggerEdgeFlash(0.75);
        this.ctx.effects.addFloatingText(pos.x, pos.y - 18, "Fallo · ¡No visto!", {
          color: "#FF4655",
          size: 13,
          duration: 0.9,
        });
        this.activeGank = null;
      }
    } else {
      this.gankSpawnTimer -= dt;
      if (this.gankSpawnTimer <= 0 && this.timeLeft > 2.2) {
        this._spawnGank();
        this.gankSpawnTimer =
          this.cfg.gankMinInterval +
          Math.random() * (this.cfg.gankMaxInterval - this.cfg.gankMinInterval);
      }
    }

    if (this.timeLeft <= 0) {
      this._finishSession();
    }
  }

  _finishSession() {
    if (this.finished) return;
    this.finished = true;

    const totalCs = this.csSecured + this.csMissed;
    const csPct = totalCs > 0 ? (this.csSecured / totalCs) * 100 : 0;

    const totalGanks = this.ganksDetected + this.ganksMissed;
    const gankPct = totalGanks > 0 ? (this.ganksDetected / totalGanks) * 100 : 0;

    const avgMapMs = this.mapReactionSamples.length
      ? Math.round(
          this.mapReactionSamples.reduce((a, b) => a + b, 0) / this.mapReactionSamples.length
        )
      : 0;

    const speedBonus = avgMapMs > 0 ? Math.max(0, 1200 - avgMapMs) * 0.75 : 0;
    const score = Math.max(
      0,
      Math.round(csPct * 18 + gankPct * 20 + this.csSecured * 40 + this.ganksDetected * 140 + speedBonus)
    );

    const combined = (csPct + gankPct) / 2;
    const grade =
      combined >= 88
        ? "S+"
        : combined >= 76
          ? "S"
          : combined >= 62
            ? "A"
            : combined >= 45
              ? "B"
              : "C";

    this.ctx.onFinish({
      score,
      grade,
      difficultyLabel: this.cfg.label,
      headline: "Entrenamiento de Visión al mapa completado",
      metrics: {
        cs_perfect_pct: Number(csPct.toFixed(1)),
        cs_secured: this.csSecured,
        cs_total: totalCs,
        ganks_detected_pct: Number(gankPct.toFixed(1)),
        ganks_detected: this.ganksDetected,
        ganks_total: totalGanks,
        avg_map_reaction_ms: avgMapMs,
        gold_earned: this.gold,
      },
      displayMetrics: [
        { label: "Precisión de CS", value: `${csPct.toFixed(1)}% (${this.csSecured}/${totalCs})` },
        { label: "Ganks detectados", value: `${gankPct.toFixed(1)}% (${this.ganksDetected}/${totalGanks})` },
        { label: "Reacción mapa", value: avgMapMs ? `${avgMapMs} ms` : "—" },
        { label: "Oro total", value: `${this.gold}g` },
        { label: "Oleadas", value: String(this.waveNumber) },
        { label: "Fallos (CS)", value: String(this.csMissed) },
      ],
    });
  }

  _drawLaneAndMinions(ctx) {
    // Lane road band in the center
    ctx.save();
    ctx.fillStyle = "rgba(24, 42, 68, 0.35)";
    ctx.beginPath();
    ctx.roundRect(60, 140, this.w - 330, 320, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(200, 155, 60, 0.2)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Visual allied minion line on the left of wave
    for (let i = 0; i < 3; i++) {
      const ax = 395;
      const ay = 225 + i * 72;
      ctx.beginPath();
      ctx.arc(ax, ay, 13, 0, Math.PI * 2);
      ctx.fillStyle = "#1E6F9F";
      ctx.fill();
      ctx.strokeStyle = "#5CC8FF";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Enemy minions with overhead HP bars & executable last-hit tick (zero shadowBlur)
    for (const m of this.minions) {
      if (!m.alive) continue;
      const executable = m.hp <= this.player.ad;

      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fillStyle = m.kind === "melee" ? "#8E2630" : "#6F286E";
      ctx.fill();
      ctx.strokeStyle = executable ? "#FFE27A" : "#E74C3C";
      ctx.lineWidth = executable ? 3 : 2;
      ctx.stroke();

      // Minion emblem
      ctx.fillStyle = "#F0E6D2";
      ctx.font = "800 10px 'Inter', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(m.kind === "melee" ? "M" : "C", m.x, m.y);

      // Overhead HP Bar
      const bw = 54;
      const bh = 8;
      const bx = m.x - bw / 2;
      const by = m.y - m.radius - 16;
      const ratio = Math.max(0, Math.min(1, m.hp / m.maxHp));
      const execRatio = Math.min(1, this.player.ad / m.maxHp);

      ctx.fillStyle = "#010A13";
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);

      ctx.fillStyle = executable ? "#F5C249" : "#E74C3C";
      ctx.fillRect(bx, by, bw * ratio, bh);

      // White Last-Hit threshold notch
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(bx + bw * execRatio - 1, by - 2, 2, bh + 4);
    }
    ctx.restore();
  }

  _drawTacticalMinimap(ctx) {
    const { x, y, size } = this.minimap;

    ctx.save();

    // Minimap container
    ctx.fillStyle = "rgba(3, 12, 24, 0.95)";
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 10);
    ctx.fill();
    ctx.strokeStyle = this.activeGank ? "#FF4655" : COLORS.gold;
    ctx.lineWidth = this.activeGank ? 2.4 : 1.8;
    ctx.stroke();

    // Stylized Summoner's Rift geometry inside minimap
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, size - 4, size - 4, 8);
    ctx.clip();

    // Dark jungle terrain
    ctx.fillStyle = "#0A1D2C";
    ctx.fillRect(x, y, size, size);

    // Diagonal River
    ctx.strokeStyle = "rgba(10, 175, 200, 0.45)";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(x + 20, y + 20);
    ctx.lineTo(x + size - 20, y + size - 20);
    ctx.stroke();

    // Lanes (Top, Mid, Bot)
    ctx.strokeStyle = "rgba(200, 155, 60, 0.25)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x + 16, y + size - 16);
    ctx.lineTo(x + 16, y + 16);
    ctx.lineTo(x + size - 16, y + 16);
    ctx.moveTo(x + 16, y + size - 16);
    ctx.lineTo(x + size - 16, y + 16);
    ctx.moveTo(x + 16, y + size - 16);
    ctx.lineTo(x + size - 16, y + size - 16);
    ctx.lineTo(x + size - 16, y + 16);
    ctx.stroke();

    // 4 Tactical Zones with key badges [1]..[4]
    this.zones.forEach((zone, idx) => {
      const p = this._getZoneCanvasPos(zone);
      const isActive = this.activeGank && this.activeGank.zoneIndex === idx;

      ctx.beginPath();
      ctx.arc(p.x, p.y, isActive ? 25 : 18, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? "rgba(255, 70, 85, 0.28)" : "rgba(10, 200, 185, 0.08)";
      ctx.fill();
      ctx.strokeStyle = isActive ? "#FF4655" : "rgba(200, 155, 60, 0.35)";
      ctx.lineWidth = isActive ? 2 : 1;
      ctx.stroke();

      // Zone key + short label
      ctx.fillStyle = "rgba(1, 10, 19, 0.85)";
      ctx.fillRect(p.x - 10, p.y + 15, 20, 14);
      ctx.fillStyle = COLORS.goldBright;
      ctx.font = "800 10px 'Inter', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(zone.key, p.x, p.y + 22);
    });

    // Active Enemy Jungler Portrait on Minimap!
    if (this.activeGank) {
      const zone = this.zones[this.activeGank.zoneIndex];
      const p = this._getZoneCanvasPos(zone);
      const img = this.ctx.getImage(`champ:${this.activeGank.jungler.id}`);

      // Pulsing fog-of-war alert halo
      const pulse = 20 + Math.sin(this.activeGank.age * 14) * 5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 70, 85, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      drawChampionUnit(ctx, {
        x: p.x,
        y: p.y,
        radius: 17,
        image: img,
        fallbackText: this.activeGank.jungler.name,
        borderColor: "#FF4655",
        showHpBar: false,
      });
    }

    ctx.restore();

    // Minimap Header label
    ctx.fillStyle = COLORS.goldBright;
    ctx.font = "800 10.5px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MINIMAPA TÁCTICO [1-4 o CLIC]", x + size / 2, y - 8);

    ctx.restore();
  }

  render(ctx) {
    drawArenaFloor(ctx, this.w, this.h, "hextech");
    this._drawLaneAndMinions(ctx);
    this.ctx.effects.drawGround(ctx);

    // Player auto projectiles (flat crisp fill — zero shadowBlur)
    ctx.fillStyle = "#FFE27A";
    for (const p of this.projectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player champion
    drawChampionUnit(ctx, {
      x: this.player.x,
      y: this.player.y,
      radius: this.player.radius,
      image: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
      fallbackText: this.ctx.champion.name,
      borderColor: COLORS.cyan,
      hp: 650,
      maxHp: 650,
      showRange: true,
      rangeRadius: this.player.attackRange,
      rangeActive: this.attackPrimed,
    });

    this._drawTacticalMinimap(ctx);
    this.ctx.effects.drawOverlay(ctx);

    const totalCs = this.csSecured + this.csMissed;
    const csPct = totalCs > 0 ? `${Math.round((this.csSecured / totalCs) * 100)}%` : "100%";
    const totalGanks = this.ganksDetected + this.ganksMissed;
    const gankPct = totalGanks > 0 ? `${Math.round((this.ganksDetected / totalGanks) * 100)}%` : "—";

    drawTopBadges(
      ctx,
      this.w,
      [
        { label: "Tiempo", value: `${this.timeLeft.toFixed(1)}s`, color: COLORS.goldBright },
        { label: "Súbditos", value: `${this.csSecured} (${csPct})`, color: "#F5C249" },
        { label: "Ganks", value: `${this.ganksDetected}/${totalGanks} (${gankPct})`, color: COLORS.cyan },
      ],
      [
        { label: "Zonas", value: "1 Top · 2 Mid · 3 Bot · 4 JG", color: COLORS.goldBright },
      ]
    );

    // Align bottom HUD left so bottom-right minimap has full breathing room
    drawBottomHud(ctx, this.w, this.h, {
      alignLeft: true,
      championName: this.ctx.champion.name,
      championImage: this.ctx.getImage(`champ:${this.ctx.champion.id}`),
      level: 7,
      hp: 650,
      maxHp: 650,
      resourceRatio: 1 - Math.min(1, this.player.attackCd * this.player.attackSpeed),
      resourceColor: COLORS.cyan,
      attackSpeed: this.player.attackSpeed,
      gold: this.gold,
      streak: this.streak,
      showSmite: false,
      itemImages: ["dorans_blade", "berserkers", "recurve_bow"].map((k) =>
        this.ctx.getImage(`item:${k}`)
      ),
    });

    this.ctx.effects.drawEdgeFlash(ctx, this.w, this.h);
  }
}
