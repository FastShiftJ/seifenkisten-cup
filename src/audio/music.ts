/** Kleine Kapelle: Tuba, Akkordeon, Holzblock und Melodie, alles berechnet. */
export type SongId = 'farm' | 'canyon' | 'snow' | 'garage';
interface Song { bpm: number; root: number; chords: string[]; melody: (number | null)[]; lead: OscillatorType; swing: number; bells?: boolean; gain: number }

const MAJ = [0, 4, 7], MIN = [0, 3, 7];
const CH: Record<string, [number, number[]]> = { I: [0, MAJ], IV: [5, MAJ], V: [7, MAJ], vi: [9, MIN], ii: [2, MIN], i: [0, MIN], VI: [8, MAJ], VII: [10, MAJ], III: [3, MAJ], v: [7, MAJ] };
const _ = null;

/** Je Takt 8 Achtel; Töne in Halbtönen über dem Grundton. */
const SONGS: Record<SongId, Song> = {
  farm: { bpm: 142, root: 53, chords: ['I', 'I', 'V', 'V', 'V', 'V', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V', 'I', 'I'], lead: 'square', swing: 0.04, gain: 1,
    melody: [7, _, 7, 9, 7, _, 4, _, 0, _, 4, _, 7, _, _, _, 5, _, 5, 7, 5, _, 2, _, -1, _, 2, _, 5, _, _, _, 5, _, 7, _, 9, _, 11, _, 14, _, 11, _, 7, _, _, _, 12, _, 11, 12, 9, _, 7, _, 4, _, _, _, _, _, _, _,
      9, _, 9, 12, 9, _, 5, _, 9, _, 12, _, 14, _, 12, _, 7, _, 7, 12, 7, _, 4, _, 7, _, 12, _, 16, _, _, _, 14, _, 12, _, 11, _, 9, _, 7, _, 5, _, 2, _, -1, _, 0, _, 4, _, 7, _, 12, _, 12, _, _, _, _, _, _, _] },
  canyon: { bpm: 152, root: 52, chords: ['i', 'i', 'VII', 'VII', 'VI', 'VI', 'VII', 'i', 'i', 'III', 'VII', 'i', 'VI', 'VII', 'i', 'i'], lead: 'sawtooth', swing: 0, gain: 0.8,
    melody: [0, _, 0, 3, 5, _, 7, _, 7, 5, 3, _, 0, _, _, _, -2, _, -2, 2, 3, _, 5, _, 2, _, -2, _, _, _, _, _, 0, _, 3, _, 8, _, 7, _, 5, _, 3, _, 0, _, 3, _, 2, _, 5, _, 10, _, 8, 7, 7, _, _, _, _, _, _, _,
      12, _, 12, 10, 7, _, 5, _, 7, _, 3, _, 7, _, _, _, 10, _, 10, 8, 5, _, 2, _, 3, _, 5, 3, 0, _, _, _, 8, _, 7, _, 5, _, 3, _, 5, _, 7, _, 10, _, _, _, 12, _, 7, _, 3, _, 2, _, 0, _, _, _, _, _, _, _] },
  snow: { bpm: 132, root: 55, chords: ['I', 'vi', 'ii', 'V', 'I', 'vi', 'IV', 'V', 'IV', 'V', 'I', 'vi', 'ii', 'V', 'I', 'I'], lead: 'triangle', swing: 0.05, bells: true, gain: 1.25,
    melody: [12, _, 7, _, 4, _, 7, 9, 12, _, 9, _, 4, _, _, _, 14, _, 9, _, 5, _, 9, _, 11, _, 7, _, 2, _, _, _, 12, _, 7, _, 4, _, 7, 9, 12, _, 16, _, 12, _, _, _, 9, _, 12, _, 17, _, 16, _, 14, _, 11, _, 7, _, _, _,
      17, _, 16, _, 12, _, 9, _, 14, _, 11, _, 7, _, _, _, 16, _, 12, _, 7, _, 12, _, 16, _, 12, _, 9, _, _, _, 14, _, 12, _, 9, _, 5, _, 7, _, 9, _, 11, _, 14, _, 12, _, 7, _, 4, _, 7, _, 12, _, _, _, _, _, _, _] },
  garage: { bpm: 104, root: 53, chords: ['I', 'vi', 'IV', 'V', 'I', 'vi', 'ii', 'V'], lead: 'triangle', swing: 0.09, gain: 1.1,
    melody: [4, _, _, 7, _, _, 9, _, 7, _, _, 4, _, _, _, _, 5, _, _, 9, _, _, 12, _, 11, _, _, 7, _, _, _, _, 12, _, _, 11, _, 7, _, _, 9, _, _, 4, _, _, _, _, 5, _, 4, _, 2, _, _, 5, 7, _, _, _, _, _, _, _] },
};
const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class Music {
  private song: Song | null = null;
  private id: SongId | null = null;
  private step = 0;
  private next = 0;
  constructor(private ctx: BaseAudioContext, private out: AudioNode, private noise: AudioBuffer) {}

  play(id: SongId | null) {
    if (id === this.id) return;
    this.id = id; this.song = id ? SONGS[id] : null;
    this.step = 0; this.next = this.ctx.currentTime + 0.12;
  }

  /** regelmäßig aufrufen: plant alles bis kurz vor „jetzt“ voraus */
  pump(ahead = 0.25) {
    const s = this.song, now = this.ctx.currentTime;
    if (!s) return;
    if (this.next < now - 0.3) this.next = now + 0.05; // nach Pause nicht nachholen
    const len = 30 / s.bpm;
    while (this.next < now + ahead) { this.beat(s, this.step, this.next + (this.step % 2 ? len * s.swing * 2 : 0), len); this.step++; this.next += len; }
  }

  private tone(type: OscillatorType, f: number, t: number, d: number, g: number, lp: number, det = 0) {
    const o = this.ctx.createOscillator(), a = this.ctx.createGain(), l = this.ctx.createBiquadFilter();
    o.type = type; o.frequency.value = f; o.detune.value = det;
    l.type = 'lowpass'; l.frequency.value = lp;
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.012); a.gain.setValueAtTime(g, t + d * 0.55); a.gain.exponentialRampToValueAtTime(0.0004, t + d);
    o.connect(l).connect(a).connect(this.out);
    o.start(t); o.stop(t + d + 0.02);
  }
  private tick(t: number, d: number, g: number, f: number, type: BiquadFilterType = 'bandpass') {
    const n = this.ctx.createBufferSource(), a = this.ctx.createGain(), l = this.ctx.createBiquadFilter();
    n.buffer = this.noise; l.type = type; l.frequency.value = f; l.Q.value = 1.2;
    a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0004, t + d);
    n.connect(l).connect(a).connect(this.out);
    n.start(t, (this.step * 0.137) % 0.8, d + 0.02);
  }

  private beat(s: Song, i: number, t: number, len: number) {
    const e = i % 8, bar = Math.floor(i / 8), [r, tri] = CH[s.chords[bar % s.chords.length]], G = s.gain;
    // Tuba auf 1 und 3
    if (e === 0 || e === 4) { this.tone('triangle', hz(s.root - 24 + r + (e ? (r >= 7 ? -5 : 7) : 0)), t, len * 1.7, 0.34 * G, 700); this.tick(t, 0.09, 0.16, 110, 'lowpass'); }
    // Akkordeon nachschlagend
    if (e === 2 || e === 6) { for (const c of tri) { this.tone('sawtooth', hz(s.root + r + c - (r > 6 ? 12 : 0)), t, len * 0.9, 0.028 * G, 1700, 6); } this.tick(t, 0.07, 0.13, 1900); }
    else if (e % 2) this.tick(t, 0.03, 0.035, 6500, 'highpass');
    if (s.bells) this.tick(t, 0.05, e % 2 ? 0.02 : 0.045, 8200, 'highpass');
    const m = s.melody[i % s.melody.length];
    if (m !== null) {
      let hold = 1;
      while (hold < 5 && s.melody[(i + hold) % s.melody.length] === null) hold++;
      const f = hz(s.root + 12 + m), g = (s.lead === 'triangle' ? 0.17 : 0.05) * G;
      this.tone(s.lead, f, t, len * hold * 0.92, g, 2400); this.tone(s.lead, f, t, len * hold * 0.92, g * 0.5, 2000, 9);
      if (s.bells) this.tone('sine', f * 2, t, len * 3, 0.05, 6000);
    }
  }
}
