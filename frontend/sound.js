/**
 * Sintetizador de audio con Web Audio API — Arena de Entrenamiento LoL.
 * Sin archivos externos: todos los efectos se generan en tiempo real.
 */

const STORAGE_KEY_VOLUME = "lol_arena_volume";
const STORAGE_KEY_MUTED = "lol_arena_muted";

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;

    const savedVol = Number(localStorage.getItem(STORAGE_KEY_VOLUME));
    this.volume = Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1 ? savedVol : 0.65;
    this.muted = localStorage.getItem(STORAGE_KEY_MUTED) === "true";
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  unlock() {
    this._ensureContext();
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, Number(value) || 0));
    localStorage.setItem(STORAGE_KEY_VOLUME, String(this.volume));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    localStorage.setItem(STORAGE_KEY_MUTED, String(this.muted));
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _playNoiseBurst({ start, duration, filterType = "bandpass", freq = 1200, q = 1.5, gain = 0.25 }) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    filter.Q.setValueAtTime(q, start);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), start + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);

    src.start(start);
    src.stop(start + duration + 0.02);
  }

  /** Subtle tactile mechanical click for right-click Move or Attack Move */
  playMoveClick(isAttackMove = false) {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isAttackMove ? "triangle" : "sine";
    osc.frequency.setValueAtTime(isAttackMove ? 960 : 640, now);
    osc.frequency.exponentialRampToValueAtTime(isAttackMove ? 380 : 250, now + 0.032);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(isAttackMove ? 0.16 : 0.12, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);

    this._playNoiseBurst({
      start: now,
      duration: 0.018,
      filterType: "highpass",
      freq: isAttackMove ? 2800 : 2000,
      q: 1.0,
      gain: isAttackMove ? 0.09 : 0.06,
    });
  }

  /** Fast projectile shot when an auto-attack leaves the champion */
  playAutoAttack() {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.075);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.22, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);

    this._playNoiseBurst({
      start: now,
      duration: 0.055,
      filterType: "bandpass",
      freq: 2200,
      q: 2.2,
      gain: 0.14,
    });
  }

  /** Crisp dry impact when auto-attack hits target */
  playAutoHit(isCrit = false) {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    // Punchy low-mid body
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isCrit ? 260 : 200, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.07);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(isCrit ? 0.32 : 0.24, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.085);

    this._playNoiseBurst({
      start: now,
      duration: 0.04,
      filterType: "bandpass",
      freq: isCrit ? 1900 : 1200,
      q: 1.4,
      gain: isCrit ? 0.24 : 0.16,
    });

    if (isCrit) {
      const critOsc = ctx.createOscillator();
      const critGain = ctx.createGain();
      critOsc.type = "sine";
      critOsc.frequency.setValueAtTime(1180, now);
      critOsc.frequency.exponentialRampToValueAtTime(680, now + 0.09);
      critGain.gain.setValueAtTime(0.001, now);
      critGain.gain.exponentialRampToValueAtTime(0.16, now + 0.005);
      critGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      critOsc.connect(critGain);
      critGain.connect(this.masterGain);
      critOsc.start(now);
      critOsc.stop(now + 0.1);
    }
  }

  /** Short low warning tone when player cancels wind-up before projectile launches */
  playAutoCanceled() {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.13);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(480, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.28, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.145);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Heavy metallic thunderbolt for Smite + optional success fanfare or fail thud */
  playSmite(outcome = "cast") {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    // Sub thunder impact
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = "sawtooth";
    boom.frequency.setValueAtTime(160, now);
    boom.frequency.exponentialRampToValueAtTime(36, now + 0.24);

    const boomFilter = ctx.createBiquadFilter();
    boomFilter.type = "lowpass";
    boomFilter.frequency.setValueAtTime(520, now);
    boomFilter.frequency.exponentialRampToValueAtTime(110, now + 0.24);

    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.exponentialRampToValueAtTime(0.38, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);

    boom.connect(boomFilter);
    boomFilter.connect(boomGain);
    boomGain.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.28);

    // Metallic lightning crack
    const crack = ctx.createOscillator();
    const crackGain = ctx.createGain();
    crack.type = "square";
    crack.frequency.setValueAtTime(1280, now);
    crack.frequency.exponentialRampToValueAtTime(280, now + 0.11);

    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.exponentialRampToValueAtTime(0.16, now + 0.004);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    crack.connect(crackGain);
    crackGain.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.13);

    this._playNoiseBurst({
      start: now,
      duration: 0.19,
      filterType: "bandpass",
      freq: 2400,
      q: 1.1,
      gain: 0.3,
    });

    if (outcome === "success") {
      // Short triumphant Hextech confirmation fanfare
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + 0.08 + idx * 0.055;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = idx === notes.length - 1 ? "triangle" : "sine";
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(0.2, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (idx === notes.length - 1 ? 0.34 : 0.14));
        o.connect(g);
        g.connect(this.masterGain);
        o.start(t);
        o.stop(t + 0.36);
      });
    } else if (outcome === "fail") {
      // Low dissonant failure tone
      [196, 146.8].forEach((freq, idx) => {
        const t = now + 0.09 + idx * 0.095;
        const o = ctx.createOscillator();
        const f = ctx.createBiquadFilter();
        const g = ctx.createGain();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(freq, t);
        o.frequency.exponentialRampToValueAtTime(freq * 0.85, t + 0.16);
        f.type = "lowpass";
        f.frequency.setValueAtTime(500, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(0.24, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(f);
        f.connect(g);
        g.connect(this.masterGain);
        o.start(t);
        o.stop(t + 0.2);
      });
    }
  }

  /** Characteristic LoL ascending two-tone Danger Ping */
  playDangerPing() {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    const tones = [
      { freq: 880, offset: 0, dur: 0.11 },
      { freq: 1244.5, offset: 0.095, dur: 0.22 },
    ];

    tones.forEach(({ freq, offset, dur }) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = "sine";
      overtone.frequency.setValueAtTime(freq * 2, t);

      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(0.25, t);

      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.28, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      overtone.connect(overGain);
      overGain.connect(g);
      g.connect(this.masterGain);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + dur + 0.02);
      overtone.stop(t + dur + 0.02);
    });
  }

  /** High-pitched metallic gold coin chime on minion last-hit */
  playLastHit() {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    const chimes = [
      { freq: 1864.66, delay: 0, dur: 0.14, gain: 0.18 },
      { freq: 2489.02, delay: 0.042, dur: 0.22, gain: 0.2 },
    ];

    chimes.forEach(({ freq, delay, dur, gain }) => {
      const t = now + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.015);
    });
  }

  /** Impact sound when the player takes damage */
  playDamageTaken() {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.3, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /** Clean Hextech completion chord */
  playSessionEnd(isRecord = false) {
    const ctx = this._ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const chord = isRecord ? [440, 554.37, 659.25, 880, 1108.73] : [392, 493.88, 587.33];

    chord.forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }
}

export const soundEngine = new SoundEngine();
