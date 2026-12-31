import { load, save } from '../core/store';
import type { Kart } from '../physics/kart';
import type { Look } from '../race/personas';

const HZ = 10;
interface Stored { v: 1; time: number; look: Look; /** x,y,z in cm und Quaternion in 1/1000, je 7 Zahlen, als Differenzen */ d: number[] }

/** Zeichnet eine Fahrt auf (10 Bilder/s) und spielt die beste als Geist ab. */
export class GhostRecorder {
  private frames: number[] = [];
  private next = 0;
  reset() { this.frames = []; this.next = 0; }
  record(t: number, k: Kart) {
    if (t + 1e-6 < this.next) return;
    this.next += 1 / HZ;
    this.frames.push(...[k.pos.x * 100, k.pos.y * 100, k.pos.z * 100, k.quat.x * 1000, k.quat.y * 1000, k.quat.z * 1000, k.quat.w * 1000].map(Math.round));
  }
  store(trackId: string, time: number, look: Look) {
    const f = this.frames, d = f.map((v, i) => (i < 7 ? v : v - f[i - 7]));
    save(`ghost:${trackId}`, { v: 1, time, look, d } satisfies Stored);
  }
}

export class Ghost {
  readonly time: number;
  readonly look: Look;
  private f: number[];
  private constructor(s: Stored) {
    this.time = s.time; this.look = s.look;
    this.f = [...s.d];
    for (let i = 7; i < this.f.length; i++) this.f[i] += this.f[i - 7];
  }
  static load(trackId: string): Ghost | null {
    const s = load<Stored | null>(`ghost:${trackId}`, null);
    if (!s || s.v !== 1 || !Array.isArray(s.d) || s.d.length < 14 || s.d.length % 7 || !s.look) return null;
    return new Ghost(s);
  }
  /** Lage zum Zeitpunkt t: [x,y,z,qx,qy,qz,qw]; false, wenn der Geist schon im Ziel ist. */
  at(t: number, out: number[]) {
    const n = this.f.length / 7, x = Math.max(0, t * HZ), i = Math.min(n - 2, Math.floor(x)), k = Math.min(1, x - i);
    const a = i * 7, b = a + 7, f = this.f;
    let dot = 0;
    for (let j = 3; j < 7; j++) dot += f[a + j] * f[b + j];
    const s = dot < 0 ? -1 : 1;
    for (let j = 0; j < 3; j++) out[j] = (f[a + j] + (f[b + j] - f[a + j]) * k) / 100;
    let l = 0;
    for (let j = 3; j < 7; j++) { out[j] = f[a + j] * (1 - k) + f[b + j] * s * k; l += out[j] ** 2; }
    l = Math.sqrt(l) || 1;
    for (let j = 3; j < 7; j++) out[j] /= l;
    return x <= n - 1;
  }
}
