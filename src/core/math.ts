export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Framerate-unabhängiger Anteil für exponentielles Annähern. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/** Kleiner deterministischer Zufallsgenerator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Glattes Value-Noise, Ergebnis -1..1. */
export function noise2(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = lerp(hash2(xi, yi), hash2(xi + 1, yi), u);
  const b = lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u);
  return lerp(a, b, v) * 2 - 1;
}

/** Gedämpfte Feder (Wackeln). */
export class Spring {
  x = 0;
  v = 0;
  constructor(public freq: number, public zeta: number) {}
  step(target: number, dt: number) {
    const w = this.freq * Math.PI * 2;
    this.v += (w * w * (target - this.x) - 2 * this.zeta * w * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  }
  kick(v: number) { this.v += v; }
  reset() { this.x = this.v = 0; }
}
