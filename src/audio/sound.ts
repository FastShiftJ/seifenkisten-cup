import { clamp } from '../core/math';
import type { Kart } from '../physics/kart';
import { Music, type SongId } from './music';

type Ctx = AudioContext | OfflineAudioContext;

/** Alle Geräusche werden berechnet; es gibt keine Audiodateien. */
export class Sound {
  private ctx: Ctx | null = null;
  private sfx!: GainNode;
  private mus!: GainNode;
  private noise!: AudioBuffer;
  private music: Music | null = null;
  private roll!: { g: GainNode; f: BiquadFilterNode };
  private wind!: { g: GainNode; f: BiquadFilterNode };
  private skid!: { g: GainNode; f: BiquadFilterNode };
  private squeak!: { g: GainNode; o: OscillatorNode };
  private song: SongId | null = null;
  private sfxOn = true;
  private musicOn = true;
  private lastRattle = 0;
  private lastCluck = -9;

  /** Browser erlauben Ton erst nach einer Berührung: hier beim ersten Tippen/Tastendruck. */
  unlock() {
    if (!this.ctx) {
      try { this.build(new AudioContext({ latencyHint: 'interactive' })); } catch { return; }
      setInterval(() => { if (!document.hidden && this.ctx?.state === 'running') this.music?.pump(); }, 60);
    }
    const c = this.ctx as AudioContext;
    if (c.state !== 'running') void c.resume().catch(() => {});
  }
  suspend() { if (this.ctx && 'suspend' in this.ctx) void (this.ctx as AudioContext).suspend().catch(() => {}); }
  resume() { if (this.ctx) this.unlock(); }

  build(ctx: Ctx) {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16;
    const master = ctx.createGain(); master.gain.value = 0.8;
    comp.connect(master).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.mus = ctx.createGain();
    this.sfx.connect(comp); this.mus.connect(comp);
    const N = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, N, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < N; i++) d[i] = Math.random() * 2 - 1;
    this.roll = this.loop('lowpass', 300, 0.8); this.wind = this.loop('bandpass', 600, 0.6); this.skid = this.loop('bandpass', 1500, 2.2);
    const o = ctx.createOscillator(), g = ctx.createGain(); // quietschende Achse
    o.type = 'triangle'; o.frequency.value = 900; g.gain.value = 0; o.connect(g).connect(this.sfx); o.start();
    this.squeak = { g, o };
    this.music = new Music(ctx, this.mus, this.noise);
    this.levels();
    this.music.play(this.song);
  }
  private loop(type: BiquadFilterType, freq: number, q: number) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(this.sfx); s.start();
    return { g, f };
  }
  private levels() {
    if (!this.ctx) return;
    this.sfx.gain.value = this.sfxOn ? 0.9 : 0;
    this.mus.gain.value = this.musicOn ? 0.42 : 0;
  }
  set(sfx: boolean, music: boolean) { this.sfxOn = sfx; this.musicOn = music; this.levels(); }
  playSong(id: SongId | null) { this.song = id; this.music?.play(id); }
  pump(ahead: number) { this.music?.pump(ahead); }

  /** Fahrgeräusche, einmal pro Bild; k = null macht still. */
  drive(k: Kart | null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, to = (p: AudioParam, v: number, s = 0.05) => p.setTargetAtTime(v, t, s);
    if (!k) { for (const x of [this.roll, this.wind, this.skid, this.squeak]) to(x.g.gain, 0, 0.08); return; }
    const v = Math.abs(k.speed), n = clamp(v / 32, 0, 1), road = k.where.onRoad;
    to(this.roll.g.gain, k.grounded ? 0.1 * Math.min(1, v / 3) + n * 0.34 : 0, k.grounded ? 0.04 : 0.02);
    to(this.roll.f.frequency, (road ? 170 : 90) + n * (road ? 620 : 300));
    to(this.wind.g.gain, n * n * 0.2 + (k.sailing ? 0.16 : 0) + k.draft * 0.07);
    to(this.wind.f.frequency, 380 + n * 900 + (k.sailing ? Math.sin(t * 9) * 160 : 0));
    const slide = k.grounded ? clamp((Math.abs(k.slip) - 2) / 7, 0, 1) : 0;
    to(this.skid.g.gain, slide * (road ? 0.3 : 0.14)); to(this.skid.f.frequency, (road ? 1150 : 500) + n * 700);
    to(this.squeak.g.gain, k.grounded && v > 1 && v < 13 ? 0.012 * Math.max(0, Math.sin(t * v * 1.4)) : 0, 0.02);
    to(this.squeak.o.frequency, 780 + Math.sin(t * 7) * 90);
    // Klappern
    if (k.grounded && v > 6 && t - this.lastRattle > 0.09 + Math.random() * 0.5 * (1.3 - n)) { this.lastRattle = t; this.knock(260 + Math.random() * 500, 0.05 + n * 0.05, 0.04); }
  }

  // ---------------------------------------------------------------- Einzelklänge
  private env(g0: number, d: number, at = 0, attack = 0.004) {
    const c = this.ctx!, g = c.createGain(), t = c.currentTime + at;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + d);
    g.connect(this.sfx);
    return g;
  }
  private osc(type: OscillatorType, f0: number, f1: number, d: number, g: number, at = 0) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), t = this.ctx.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    o.connect(this.env(g, d, at)); o.start(t); o.stop(t + d + 0.02);
  }
  private hiss(type: BiquadFilterType, f0: number, f1: number, d: number, g: number, at = 0, attack = 0.004, q = 1) {
    if (!this.ctx) return;
    const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), t = c.currentTime + at;
    n.buffer = this.noise; n.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d);
    n.connect(f).connect(this.env(g, d, at, attack)); n.start(t, Math.random() * 1.5); n.stop(t + d + 0.02);
  }
  private knock(f: number, g: number, d = 0.08, at = 0) { this.osc('triangle', f, f * 0.6, d, g, at); this.hiss('bandpass', f * 3, f * 2, d * 0.6, g * 0.6, at); }

  /** near 0..1: wie nah am Spieler */
  crash(force: number, near = 1) {
    const g = clamp(force / 12, 0.12, 1) * near;
    this.hiss('lowpass', 2600, 160, 0.28, 0.6 * g); this.osc('sine', 150, 45, 0.24, 0.7 * g);
    const n = Math.round(clamp(force / 2, 2, 6));
    for (let i = 0; i < n; i++) this.knock(240 + Math.random() * 760, 0.3 * g, 0.09, i * 0.045 + Math.random() * 0.03);
    if (force > 8) this.osc('square', 520 + Math.random() * 80, 460, 0.35, 0.05 * g, 0.06); // Topfdeckel
  }
  land(force: number) { const g = clamp(force / 16, 0.15, 0.9); this.osc('sine', 120, 48, 0.2, 0.7 * g); this.knock(330, 0.25 * g, 0.09, 0.03); this.osc('triangle', 170, 420, 0.22, 0.1 * g, 0.05); }
  boost(level: number) { this.hiss('bandpass', 400, 2600, 0.5, 0.45, 0, 0.05, 0.8); this.osc('sawtooth', 220 * level, 660 * level, 0.28, 0.09); }
  foam() { this.hiss('highpass', 2500, 900, 0.95, 0.5, 0, 0.02, 0.5); this.hiss('bandpass', 700, 300, 0.9, 0.4, 0, 0.03); }
  sail(on: boolean) { this.hiss('lowpass', on ? 500 : 1200, on ? 1500 : 200, 0.22, 0.6, 0, 0.03); }
  cluck(near = 1) {
    if (!this.ctx || this.ctx.currentTime - this.lastCluck < 0.12) return;
    this.lastCluck = this.ctx.currentTime;
    const f = 620 + Math.random() * 240;
    this.osc('sawtooth', f, f * 0.75, 0.07, 0.13 * near); this.osc('sawtooth', f * 1.05, f * 0.8, 0.07, 0.12 * near, 0.1); this.osc('sawtooth', f, f * 1.9, 0.26, 0.17 * near, 0.2);
  }
  pass() { this.osc('triangle', 660, 990, 0.12, 0.14); }
  beep(go = false) { this.osc('square', go ? 880 : 440, go ? 880 : 440, go ? 0.5 : 0.16, 0.13); if (go) { this.osc('square', 1108, 1108, 0.5, 0.08); this.cheer(0.5); } }
  cheer(g = 1) { this.hiss('bandpass', 900, 1300, 1.5, 0.22 * g, 0, 0.25, 0.7); for (let i = 0; i < 5; i++) this.osc('sawtooth', 480 + Math.random() * 300, 700 + Math.random() * 300, 0.5, 0.018 * g, Math.random() * 0.5); }
  finish(place: number) {
    const n = place === 1 ? [0, 4, 7, 12, 7, 12, 16] : place <= 3 ? [0, 4, 7, 12] : [7, 5, 4, 0];
    n.forEach((x, i) => { const f = 392 * 2 ** (x / 12); this.osc('square', f, f, 0.24, 0.12, i * 0.13); this.osc('triangle', f / 2, f / 2, 0.24, 0.2, i * 0.13); });
    if (place <= 3) this.cheer();
  }
  coin(n = 1) { for (let i = 0; i < n; i++) { this.osc('square', 988, 988, 0.07, 0.07, i * 0.09); this.osc('square', 1319, 1319, 0.22, 0.07, i * 0.09 + 0.07); } }
  click() { this.knock(520, 0.22, 0.05); }
  hammer() { [0, 0.13, 0.26].forEach((t, i) => this.knock(420 + i * 90, 0.45, 0.09, t)); this.coin(1); }
  nope() { this.osc('square', 180, 130, 0.2, 0.12); }
}
