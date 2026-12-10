/**
 * Shared CPU-friendly 2D Canvas visual effects, ground click arrows,
 * floating combat text, and LoL-style in-game bottom HUD.
 * Zero shadowBlur, zero per-frame gradients, zero custom Canvas cursor.
 */

export const COLORS = {
  bgDeep: "#091428",
  bgDark: "#010A13",
  gold: "#C89B3C",
  goldBright: "#F0E6D2",
  goldMuted: "#785A28",
  cyan: "#0AC8B9",
  cyanSoft: "rgba(10, 200, 185, 0.25)",
  moveGreen: "#2EE59D",
  attackRed: "#FF4655",
  critOrange: "#FF8C32",
  hpAlly: "#26C281",
  hpEnemy: "#E74C3C",
  hpWarn: "#F39C12",
  manaBlue: "#1E88E5",
};

const FLOOR_COLORS = {
  hextech: "#091428",
  river: "#091A2E",
  pit: "#0D1326",
};

// Offscreen floor cache so static grid is painted once per size/variant
const floorCache = new Map();

function getCachedFloorCanvas(w, h, variant) {
  const key = `${variant}:${w}x${h}`;
  if (floorCache.has(key)) return floorCache.get(key);

  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const octx = off.getContext("2d");

  octx.fillStyle = FLOOR_COLORS[variant] || FLOOR_COLORS.hextech;
  octx.fillRect(0, 0, w, h);

  // Clean subtle Hextech grid baked once
  octx.strokeStyle = "rgba(200, 155, 60, 0.06)";
  octx.lineWidth = 1;
  octx.beginPath();
  const step = 64;
  for (let x = step / 2; x < w; x += step) {
    octx.moveTo(x, 0);
    octx.lineTo(x, h);
  }
  for (let y = step / 2; y < h; y += step) {
    octx.moveTo(0, y);
    octx.lineTo(w, y);
  }
  octx.stroke();

  // Subtle inner border accent
  octx.strokeStyle = "rgba(200, 155, 60, 0.14)";
  octx.lineWidth = 1.5;
  octx.strokeRect(18, 18, w - 36, h - 36);

  floorCache.set(key, off);
  return off;
}

export class EffectsManager {
  constructor() {
    this.groundClicks = [];
    this.floatingTexts = [];
    this.particles = [];
    this.pings = [];
    this.lightningBolts = [];
    this.edgeFlash = 0;
  }

  clear() {
    this.groundClicks = [];
    this.floatingTexts = [];
    this.particles = [];
    this.pings = [];
    this.lightningBolts = [];
    this.edgeFlash = 0;
  }

  triggerEdgeFlash(intensity = 0.65) {
    this.edgeFlash = Math.min(1, Math.max(this.edgeFlash, intensity));
  }

  addComboCallout(x, y, combo) {
    if (combo >= 3 && (combo === 3 || combo % 5 === 0)) {
      this.addFloatingText(x, y, `Combo x${combo}`, {
        color: COLORS.cyan,
        size: 16,
        vy: -68,
        duration: 0.95,
      });
    }
  }

  addGroundClick(x, y, type = "move") {
    this.groundClicks.push({
      x,
      y,
      type, // 'move' (green) | 'attack' (red)
      age: 0,
      duration: 0.36,
    });
  }

  addFloatingText(x, y, text, options = {}) {
    this.floatingTexts.push({
      x,
      y,
      vx: options.vx ?? (Math.random() - 0.5) * 16,
      vy: options.vy ?? -54,
      text: String(text),
      color: options.color ?? COLORS.goldBright,
      stroke: options.stroke ?? "#010A13",
      size: options.size ?? 17,
      bold: options.bold ?? true,
      age: 0,
      duration: options.duration ?? 0.9,
    });
  }

  addParticles(x, y, count = 10, options = {}) {
    const color = options.color ?? COLORS.gold;
    const speedMin = options.speedMin ?? 55;
    const speedMax = options.speedMax ?? 180;
    const sizeMin = options.sizeMin ?? 2;
    const sizeMax = options.sizeMax ?? 4.5;
    const duration = options.duration ?? 0.4;

    for (let i = 0; i < count; i++) {
      const angle =
        options.angle !== undefined
          ? options.angle + (Math.random() - 0.5) * (options.spread ?? Math.PI)
          : Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color,
        age: 0,
        duration: duration * (0.7 + Math.random() * 0.45),
        gravity: options.gravity ?? 0,
      });
    }
  }

  addDangerPing(x, y) {
    this.pings.push({
      x,
      y,
      color: "#FF4655",
      maxRadius: 42,
      age: 0,
      duration: 0.85,
      isDanger: true,
    });
  }

  addSmiteBolt(x, y, success = true) {
    const segments = [];
    const curX = x + (Math.random() - 0.5) * 28;
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const nextX = x * t + curX * (1 - t) + (i < steps ? (Math.random() - 0.5) * 32 : 0);
      const nextY = 20 + (y - 20) * t;
      segments.push({ x: nextX, y: nextY });
    }
    this.lightningBolts.push({
      segments,
      x,
      y,
      color: success ? "#FFE27A" : "#FF5A5F",
      age: 0,
      duration: 0.42,
    });
    this.addParticles(x, y, 22, {
      color: success ? "#FFD452" : "#FF5A5F",
      speedMin: 80,
      speedMax: 260,
      sizeMin: 2.5,
      sizeMax: 5.5,
      duration: 0.5,
    });
  }

  update(dt) {
    this.groundClicks = this.groundClicks.filter((c) => {
      c.age += dt;
      return c.age < c.duration;
    });

    this.floatingTexts = this.floatingTexts.filter((f) => {
      f.age += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
      return f.age < f.duration;
    });

    this.particles = this.particles.filter((p) => {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      return p.age < p.duration;
    });

    this.pings = this.pings.filter((p) => {
      p.age += dt;
      return p.age < p.duration;
    });

    this.lightningBolts = this.lightningBolts.filter((b) => {
      b.age += dt;
      return b.age < b.duration;
    });

    if (this.edgeFlash > 0) {
      this.edgeFlash = Math.max(0, this.edgeFlash - dt * 2.8);
    }
  }

  /** Destello rojo sutil en los bordes del Canvas al recibir daño o fallar */
  drawEdgeFlash(ctx, w, h) {
    if (this.edgeFlash <= 0.01) return;
    const a = this.edgeFlash;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 58, 74, ${(a * 0.48).toFixed(3)})`;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    ctx.strokeStyle = `rgba(255, 58, 74, ${(a * 0.22).toFixed(3)})`;
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, w - 22, h - 22);

    ctx.strokeStyle = `rgba(255, 58, 74, ${(a * 0.1).toFixed(3)})`;
    ctx.lineWidth = 36;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.restore();
  }

  drawGround(ctx) {
    if (!this.groundClicks.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const click of this.groundClicks) {
      const t = click.age / click.duration;
      const alpha = 1 - t;
      const color = click.type === "attack" ? COLORS.attackRed : COLORS.moveGreen;
      const dist = 24 * (1 - t * 0.72);

      ctx.globalAlpha = Math.max(0, alpha);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;

      // Single batched path for ring + 4 converging chevrons
      ctx.beginPath();
      const ringR = 5 + 14 * (1 - t);
      ctx.arc(click.x, click.y, ringR, 0, Math.PI * 2);

      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const tipX = click.x + cos * dist;
        const tipY = click.y + sin * dist;
        const baseX = click.x + cos * (dist + 7);
        const baseY = click.y + sin * (dist + 7);
        const perpX = -sin * 4.5;
        const perpY = cos * 4.5;

        ctx.moveTo(baseX + perpX, baseY + perpY);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(baseX - perpX, baseY - perpY);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawOverlay(ctx) {
    // Particles (simple crisp squares/rects — fastest possible 2D draw on CPU)
    if (this.particles.length) {
      ctx.save();
      for (const p of this.particles) {
        const alpha = Math.max(0, 1 - p.age / p.duration);
        const r = p.size * (0.4 + 0.6 * alpha);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    // Lightning bolts (Smite) — pure flat crisp strokes, zero shadowBlur
    if (this.lightningBolts.length) {
      ctx.save();
      ctx.lineJoin = "round";
      for (const bolt of this.lightningBolts) {
        const alpha = Math.max(0, 1 - bolt.age / bolt.duration);
        ctx.globalAlpha = alpha;

        ctx.beginPath();
        bolt.segments.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.strokeStyle = bolt.color;
        ctx.lineWidth = 8 * alpha + 2;
        ctx.stroke();

        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.5 * alpha + 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(bolt.x, bolt.y, 18 + (1 - alpha) * 46, 0, Math.PI * 2);
        ctx.strokeStyle = bolt.color;
        ctx.lineWidth = 3 * alpha;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Expanding Danger Pings
    if (this.pings.length) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const ping of this.pings) {
        const t = ping.age / ping.duration;
        const alpha = Math.max(0, 1 - t);
        ctx.globalAlpha = alpha;

        ctx.beginPath();
        ctx.arc(ping.x, ping.y, 8 + t * ping.maxRadius, 0, Math.PI * 2);
        ctx.strokeStyle = ping.color;
        ctx.lineWidth = 2.8;
        ctx.stroke();

        if (ping.isDanger) {
          ctx.beginPath();
          ctx.arc(ping.x, ping.y, 4 + t * ping.maxRadius * 0.55, 0, Math.PI * 2);
          ctx.strokeStyle = "#FFD166";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = "#FF4655";
          ctx.font = "900 20px 'Inter', 'Segoe UI', sans-serif";
          ctx.fillText("!", ping.x, ping.y - 4 - t * 10);
        }
      }
      ctx.restore();
    }

    // Floating combat texts
    if (this.floatingTexts.length) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3.5;
      for (const f of this.floatingTexts) {
        const t = f.age / f.duration;
        const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
        ctx.globalAlpha = alpha;
        ctx.font = `${f.bold ? "800" : "600"} ${f.size}px 'Inter', 'Segoe UI', sans-serif`;
        ctx.strokeStyle = f.stroke;
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();
    }
  }
}

/**
 * Draw a circular champion portrait (or stylized fallback) with LoL HP bar and optional wind-up meter.
 */
export function drawChampionUnit(ctx, opts) {
  const {
    x,
    y,
    radius = 24,
    image = null,
    fallbackText = "?",
    fallbackColor = "#1C3554",
    borderColor = COLORS.gold,
    hp = 100,
    maxHp = 100,
    hpColor = COLORS.hpAlly,
    showHpBar = true,
    showRange = false,
    rangeRadius = 260,
    rangeActive = false,
    windupProgress = 0,
    windupReady = false,
    windupActive = false,
    label = "",
  } = opts;

  ctx.save();

  // Attack range ring
  if (showRange && rangeRadius > 0) {
    ctx.beginPath();
    ctx.arc(x, y, rangeRadius, 0, Math.PI * 2);
    ctx.strokeStyle = rangeActive ? "rgba(255, 70, 85, 0.55)" : "rgba(10, 200, 185, 0.22)";
    ctx.lineWidth = rangeActive ? 1.8 : 1.2;
    ctx.stroke();
  }

  // Flat ground shadow
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.88, radius * 0.88, radius * 0.32, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.fill();

  // Clipped portrait circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.clip();

  if (image && image.complete && image.naturalWidth > 0) {
    const drawSize = radius * 2.28;
    ctx.drawImage(image, x - drawSize / 2, y - drawSize / 2, drawSize, drawSize);
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.fillStyle = COLORS.goldBright;
    ctx.font = `700 ${Math.round(radius * 0.72)}px 'Inter', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fallbackText.slice(0, 2).toUpperCase(), x, y);
  }
  ctx.restore();

  // Outer Hextech ring
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Overhead HP bar
  if (showHpBar && maxHp > 0) {
    const barW = Math.max(54, radius * 2.5);
    const barH = 8;
    const bx = x - barW / 2;
    const by = y - radius - 18;
    const ratio = Math.max(0, Math.min(1, hp / maxHp));

    ctx.fillStyle = "#010A13";
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);

    ctx.fillStyle = hpColor;
    ctx.fillRect(bx, by, barW * ratio, barH);

    // Batched HP ticks
    const segments = Math.min(8, Math.max(2, Math.floor(maxHp / 100)));
    ctx.strokeStyle = "rgba(1, 10, 19, 0.65)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < segments; i++) {
      const sx = bx + (barW * i) / segments;
      ctx.moveTo(sx, by);
      ctx.lineTo(sx, by + barH);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(200, 155, 60, 0.65)";
    ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);
  }

  // Wind-up cast bar directly above HP bar (Kiting orb-walk visual trainer)
  if (windupActive) {
    const barW = Math.max(54, radius * 2.5);
    const barH = 6;
    const bx = x - barW / 2;
    const by = y - radius - 29;
    const clamped = Math.max(0, Math.min(1, windupProgress));

    ctx.fillStyle = "#010A13";
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);

    ctx.fillStyle = windupReady ? "#2EE59D" : "#F5B841";
    ctx.fillRect(bx, by, barW * clamped, barH);

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(bx + barW - 2, by - 1, 2, barH + 2);
  }

  if (label) {
    ctx.font = "700 11px 'Inter', 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(240, 230, 210, 0.88)";
    ctx.fillText(label, x, y + radius + 16);
  }

  ctx.restore();
}

/**
 * Draw radial cooldown sweep on a summoner spell icon (Smite).
 */
function drawSpellSlot(ctx, x, y, size, img, cooldown, maxCooldown, keyLabel, highlighted = false) {
  ctx.save();

  ctx.fillStyle = "#04101F";
  ctx.fillRect(x, y, size, size);

  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, x, y, size, size);
  } else {
    ctx.fillStyle = "#12263F";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = COLORS.goldBright;
    ctx.font = "700 12px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(keyLabel, x + size / 2, y + size / 2);
  }

  const onCooldown = cooldown > 0.02 && maxCooldown > 0;
  if (onCooldown) {
    const ratio = Math.min(1, cooldown / maxCooldown);
    ctx.fillStyle = "rgba(1, 10, 19, 0.5)";
    ctx.fillRect(x, y, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, size, size);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(x + size / 2, y + size / 2);
    ctx.arc(
      x + size / 2,
      y + size / 2,
      size * 0.85,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * ratio,
      false
    );
    ctx.closePath();
    ctx.fillStyle = "rgba(9, 20, 40, 0.72)";
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#F0E6D2";
    ctx.font = "800 16px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = cooldown >= 10 ? String(Math.ceil(cooldown)) : cooldown.toFixed(1);
    ctx.strokeStyle = "#010A13";
    ctx.lineWidth = 3;
    ctx.strokeText(label, x + size / 2, y + size / 2);
    ctx.fillText(label, x + size / 2, y + size / 2);
  }

  ctx.strokeStyle = highlighted ? "#0AC8B9" : onCooldown ? "#5B4A27" : COLORS.gold;
  ctx.lineWidth = highlighted ? 2.4 : 1.8;
  ctx.strokeRect(x, y, size, size);

  const badgeW = 18;
  const badgeH = 16;
  ctx.fillStyle = "#010A13";
  ctx.fillRect(x + size - badgeW + 1, y + size - badgeH + 1, badgeW, badgeH);
  ctx.strokeStyle = COLORS.goldMuted;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + size - badgeW + 1, y + size - badgeH + 1, badgeW, badgeH);

  ctx.fillStyle = COLORS.goldBright;
  ctx.font = "800 10px 'Inter', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(keyLabel.toUpperCase(), x + size - badgeW / 2 + 1, y + size - badgeH / 2 + 1);

  ctx.restore();
}

/**
 * Render the League of Legends style bottom HUD directly inside the Canvas.
 * Flat clean fills (no gradients, no shadowBlur).
 */
export function drawBottomHud(ctx, canvasW, canvasH, state) {
  const showSmite = state.showSmite !== false;
  const hudW = Math.min(showSmite ? 560 : 504, canvasW - 28);
  const hudH = 82;
  const hudX = state.alignLeft ? 20 : (canvasW - hudW) / 2;
  const hudY = canvasH - hudH - 12;

  ctx.save();

  // Solid Hextech HUD container
  ctx.fillStyle = "rgba(6, 16, 32, 0.94)";
  ctx.beginPath();
  ctx.roundRect(hudX, hudY, hudW, hudH, 10);
  ctx.fill();

  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 1. Circular Champion Portrait
  const portraitR = 30;
  const px = hudX + 44;
  const py = hudY + hudH / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(px, py, portraitR, 0, Math.PI * 2);
  ctx.clip();
  if (state.championImage && state.championImage.complete && state.championImage.naturalWidth > 0) {
    const s = portraitR * 2.24;
    ctx.drawImage(state.championImage, px - s / 2, py - s / 2, s, s);
  } else {
    ctx.fillStyle = "#162C4A";
    ctx.fillRect(px - portraitR, py - portraitR, portraitR * 2, portraitR * 2);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(px, py, portraitR, 0, Math.PI * 2);
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Level badge
  ctx.beginPath();
  ctx.arc(px + 22, py + 21, 11, 0, Math.PI * 2);
  ctx.fillStyle = "#010A13";
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = COLORS.goldBright;
  ctx.font = "800 10px 'Inter', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(state.level ?? 18), px + 22, py + 21.5);

  // 2. Center Bars: Champion Name / AS / Gold + Segmented Health Bar
  const centerX = hudX + 86;
  const rightSectionW = (showSmite ? 58 : 0) + 114;
  const centerW = hudW - 86 - rightSectionW - 14;

  const champLabel = state.championName || "Tirador";
  ctx.font = "700 11px 'Inter', sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.goldBright;
  ctx.fillText(champLabel, centerX, hudY + 17);

  ctx.textAlign = "right";
  ctx.fillStyle = "#F5C249";
  ctx.fillText(`● ${Math.round(state.gold ?? 0)}g`, centerX + centerW, hudY + 17);

  ctx.fillStyle = "#0AC8B9";
  ctx.fillText(`VA ${Number(state.attackSpeed ?? 1.5).toFixed(2)}`, centerX + centerW - 62, hudY + 17);

  // Segmented HP Bar (flat clean fill)
  const hpY = hudY + 30;
  const hpH = 20;
  const hpRatio = Math.max(0, Math.min(1, (state.hp ?? 100) / Math.max(1, state.maxHp ?? 100)));

  ctx.fillStyle = "#040E1A";
  ctx.fillRect(centerX, hpY, centerW, hpH);

  ctx.fillStyle = hpRatio > 0.35 ? "#26B56A" : "#D63D36";
  ctx.fillRect(centerX, hpY, centerW * hpRatio, hpH);

  const ticks = Math.min(10, Math.max(3, Math.round((state.maxHp ?? 500) / 100)));
  ctx.strokeStyle = "rgba(1, 10, 19, 0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < ticks; i++) {
    const tx = centerX + (centerW * i) / ticks;
    ctx.moveTo(tx, hpY);
    ctx.lineTo(tx, hpY + hpH);
  }
  ctx.stroke();

  ctx.strokeStyle = COLORS.goldMuted;
  ctx.strokeRect(centerX, hpY, centerW, hpH);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 11px 'Inter', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `${Math.ceil(state.hp ?? 0)} / ${Math.ceil(state.maxHp ?? 100)}`,
    centerX + centerW / 2,
    hpY + hpH / 2 + 0.5
  );

  // Resource / Attack-ready bar below HP
  const resY = hpY + hpH + 5;
  const resH = 10;
  const resRatio = Math.max(0, Math.min(1, state.resourceRatio ?? 1));
  ctx.fillStyle = "#040E1A";
  ctx.fillRect(centerX, resY, centerW, resH);
  ctx.fillStyle = state.resourceColor || COLORS.manaBlue;
  ctx.fillRect(centerX, resY, centerW * resRatio, resH);
  ctx.strokeStyle = "rgba(200, 155, 60, 0.4)";
  ctx.strokeRect(centerX, resY, centerW, resH);

  // 3. Optional Smite Summoner Spell slot
  let nextX = centerX + centerW + 14;
  if (showSmite) {
    const spellSize = 44;
    const spellY = hudY + (hudH - spellSize) / 2;
    drawSpellSlot(
      ctx,
      nextX,
      spellY,
      spellSize,
      state.smiteImage,
      state.smiteCd ?? 0,
      state.smiteMaxCd ?? 15,
      state.smiteKey || "D",
      state.highlightSmite
    );
    nextX += spellSize + 12;
  }

  // 4. Reference Items + Streak Counter on the right
  const itemSize = 28;
  const items = state.itemImages || [];
  for (let i = 0; i < 3; i++) {
    const ix = nextX + i * (itemSize + 5);
    const iy = hudY + 13;
    ctx.fillStyle = "#040E1A";
    ctx.fillRect(ix, iy, itemSize, itemSize);
    const img = items[i];
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, ix, iy, itemSize, itemSize);
    }
    ctx.strokeStyle = COLORS.goldMuted;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(ix, iy, itemSize, itemSize);
  }

  ctx.fillStyle = "rgba(10, 200, 185, 0.14)";
  ctx.beginPath();
  ctx.roundRect(nextX, hudY + 47, 94, 22, 5);
  ctx.fill();
  ctx.strokeStyle = "rgba(10, 200, 185, 0.45)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = COLORS.goldBright;
  ctx.font = "800 11px 'Inter', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`COMBO ×${state.streak ?? 0}`, nextX + 47, hudY + 58);

  ctx.restore();
}

/**
 * Blit cached static Hextech arena floor in a single fast drawImage call.
 */
export function drawArenaFloor(ctx, w, h, variant = "hextech") {
  const cached = getCachedFloorCanvas(w, h, variant);
  ctx.drawImage(cached, 0, 0);
}

/**
 * Draw top-left / top-right compact live status pills inside the Canvas.
 */
export function drawTopBadges(ctx, canvasW, leftItems = [], rightItems = []) {
  ctx.save();

  const drawPill = (x, y, label, value, accent = COLORS.gold) => {
    ctx.font = "700 10px 'Inter', sans-serif";
    const lw = ctx.measureText(label).width;
    ctx.font = "800 14px 'Inter', sans-serif";
    const vw = ctx.measureText(value).width;
    const pw = Math.max(82, Math.max(lw, vw) + 22);
    const ph = 40;

    ctx.fillStyle = "rgba(3, 11, 24, 0.9)";
    ctx.beginPath();
    ctx.roundRect(x, y, pw, ph, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(200, 155, 60, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "rgba(240, 230, 210, 0.65)";
    ctx.font = "700 9.5px 'Inter', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(label.toUpperCase(), x + 10, y + 6);

    ctx.fillStyle = accent;
    ctx.font = "800 14px 'Inter', sans-serif";
    ctx.fillText(value, x + 10, y + 19);

    return pw;
  };

  let curX = 16;
  for (const item of leftItems) {
    const w = drawPill(curX, 14, item.label, String(item.value), item.color || COLORS.goldBright);
    curX += w + 8;
  }

  let rightX = canvasW - 16;
  for (let i = rightItems.length - 1; i >= 0; i--) {
    const item = rightItems[i];
    ctx.font = "700 10px 'Inter', sans-serif";
    const lw = ctx.measureText(item.label).width;
    ctx.font = "800 14px 'Inter', sans-serif";
    const vw = ctx.measureText(String(item.value)).width;
    const pw = Math.max(82, Math.max(lw, vw) + 22);
    rightX -= pw;
    drawPill(rightX, 14, item.label, String(item.value), item.color || COLORS.cyan);
    rightX -= 8;
  }

  ctx.restore();
}
