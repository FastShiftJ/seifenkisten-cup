import { clamp, lerp, noise2, rng, smoothstep } from '../core/math';

/** Ein Streckenabschnitt: Länge, Kurvenwinkel (+ = links), Gefälle in %. */
export interface Segment {
  len: number;
  turn?: number;
  slope: number;
  width?: number;
  /** Bodenwellen: [Amplitude m, Wellenlänge m] */
  waves?: [number, number];
}

export type PropKind = 'bale' | 'roundBale' | 'ramp' | 'cone' | 'sign';
export interface Deco { x: number; y: number; z: number; size: number; yaw: number }
export interface PropDef {
  kind: PropKind;
  /** Position entlang der Strecke (m) und seitlich (+ = links). */
  s: number;
  u: number;
  yaw?: number;
  /** nur Rampen */
  w?: number; l?: number; h?: number;
}

export interface TrackDef {
  name: string;
  seed: number;
  startHeight: number;
  startS: number;
  finishS: number;
  segments: Segment[];
  props: PropDef[];
}

export interface Sample {
  x: number; y: number; z: number;
  heading: number;
  s: number;
  hw: number;
  curv: number;
}

export interface Where {
  s: number;
  /** seitlicher Abstand zur Mitte, + = links */
  u: number;
  hw: number;
  heading: number;
  curv: number;
  onRoad: boolean;
}

export const CELL = 1.5;
const CORRIDOR = 46;
const FAR = 1e3;

/**
 * Strecke = Mittellinie + Höhenfeld. Das Höhenfeld ist die einzige Quelle für
 * Grafik und Physik, damit Räder und Bild nie auseinanderlaufen.
 */
export class Track {
  readonly samples: Sample[] = [];
  readonly length: number;
  /** Rasterpunkte in x (nx) und z (nz) */
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly heights: Float32Array;
  /** seitlicher Abstand und Streckenmeter je Rasterpunkt */
  readonly latU: Float32Array;
  readonly alongS: Float32Array;
  readonly halfW: Float32Array;
  /** Bäume und Felsen: fest, mit Kollision */
  readonly pines: Deco[] = [];
  readonly trees: Deco[] = [];
  readonly rocks: Deco[] = [];
  /** Kurvenschilder an der Außenseite */
  readonly signs: PropDef[] = [];

  constructor(readonly def: TrackDef) {
    this.buildCenterline();
    this.length = this.samples.length - 1;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of this.samples) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const pad = 75;
    this.x0 = minX - pad;
    this.z0 = minZ - pad;
    this.nx = Math.ceil((maxX - minX + pad * 2) / CELL) + 1;
    this.nz = Math.ceil((maxZ - minZ + pad * 2) / CELL) + 1;
    const n = this.nx * this.nz;
    this.heights = new Float32Array(n);
    this.latU = new Float32Array(n).fill(FAR);
    this.alongS = new Float32Array(n);
    this.halfW = new Float32Array(n).fill(5);
    this.buildTerrain();
    this.scatter();
  }

  private scatter() {
    const r = rng(this.def.seed * 101 + 5);
    for (let i = 0; i < 2600; i++) {
      const gi = Math.floor(r() * (this.nx - 6)) + 3, gj = Math.floor(r() * (this.nz - 6)) + 3;
      const id = gj * this.nx + gi;
      const gap = Math.abs(this.latU[id]) - this.halfW[id];
      const x = this.x0 + (gi + r()) * CELL, z = this.z0 + (gj + r()) * CELL;
      const dense = noise2(x * 0.03 + 9, z * 0.03);
      const pick = r(), size = 0.8 + r() * 0.7, yaw = r() * 6.28;
      if (gap < 9 || (gap > 60 && r() < 0.5) || pick > 0.33 + dense * 0.35) continue;
      const d = { x, y: this.heightAt(x, z) - 0.15, z, size, yaw };
      if (pick < 0.035) this.rocks.push(d);
      else if (dense + r() * 0.5 > 0.2) this.pines.push(d);
      else this.trees.push(d);
    }
    for (let s = 30; s < this.length - 30; s += 8) {
      const p = this.at(s);
      if (Math.abs(p.curv) < 0.026) continue;
      const out = -Math.sign(p.curv);
      this.signs.push({ kind: 'sign', s, u: out * (p.hw + 3.6), yaw: Math.PI + out * 0.35 });
    }
  }

  private buildCenterline() {
    // 1) Rohwerte pro Meter
    const curv: number[] = [], slope: number[] = [], hw: number[] = [], wave: number[] = [];
    for (const seg of this.def.segments) {
      const k = ((seg.turn ?? 0) * Math.PI) / 180 / seg.len;
      for (let i = 0; i < seg.len; i++) {
        curv.push(k);
        slope.push(seg.slope / 100);
        hw.push((seg.width ?? 11) / 2);
        const fade = smoothstep(0, 10, i) * smoothstep(0, 10, seg.len - i);
        wave.push(seg.waves ? fade * seg.waves[0] * (1 - Math.cos((i / seg.waves[1]) * Math.PI * 2)) * 0.5 : 0);
      }
    }
    // 2) glätten, damit Kurven weich ein- und auslaufen
    const k = blur(blur(curv, 7), 7), sl = blur(blur(slope, 9), 9), w = blur(hw, 10);
    // 3) aufintegrieren
    let x = 0, z = 0, y = this.def.startHeight, th = 0;
    for (let i = 0; i < k.length; i++) {
      this.samples.push({ x, y: y + wave[i], z, heading: th, s: i, hw: w[i], curv: k[i] });
      th += k[i] / 2;
      x += Math.sin(th);
      z += Math.cos(th);
      th += k[i] / 2;
      y -= sl[i];
    }
  }

  private buildTerrain() {
    const { samples, nx, nz, x0, z0 } = this;
    const n = nx * nz;
    const best = new Float32Array(n).fill(Infinity);
    const bestI = new Int32Array(n).fill(-1);
    const r = Math.ceil(CORRIDOR / CELL);
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      const ci = Math.round((p.x - x0) / CELL), cj = Math.round((p.z - z0) / CELL);
      for (let j = Math.max(0, cj - r); j <= Math.min(nz - 1, cj + r); j++) {
        const dz = z0 + j * CELL - p.z;
        for (let a = Math.max(0, ci - r); a <= Math.min(nx - 1, ci + r); a++) {
          const dx = x0 + a * CELL - p.x;
          const d = dx * dx + dz * dz;
          const id = j * nx + a;
          if (d < best[id]) { best[id] = d; bestI[id] = i; }
        }
      }
    }
    // Grobes Hügelland: abstandsgewichtetes Mittel aller Streckenhöhen
    const coarse = samples.filter((_, i) => i % 10 === 0);
    const seed = this.def.seed;
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * CELL;
      for (let a = 0; a < nx; a++) {
        const x = x0 + a * CELL;
        const id = j * nx + a;
        const bi = bestI[id];
        const near = bi >= 0 ? this.project(x, z, bi) : null;
        const au = near ? Math.abs(near.u) : FAR;
        if (near) {
          this.latU[id] = near.u;
          this.alongS[id] = near.s;
          this.halfW[id] = near.hw;
        }
        let hill = 0;
        if (au > 7) {
          let sw = 0, sh = 0;
          for (const c of coarse) {
            const dx = x - c.x, dz = z - c.z;
            const d2 = dx * dx + dz * dz + 40;
            const w = 1 / (d2 * d2);
            sw += w; sh += w * c.y;
          }
          const rough = noise2(x * 0.022 + seed, z * 0.022) * 7 + noise2(x * 0.07, z * 0.07 + seed) * 1.6;
          hill = sh / sw + 6 + rough;
        }
        if (!near) { this.heights[id] = hill; continue; }
        // Rinne: Straße eben, Schultern steigen an und lenken sanft zurück
        const over = Math.max(0, au - near.hw - 1);
        const bank = 0.045 * over * over;
        const road = near.y + Math.min(bank, 9) + (over > 0 ? noise2(x * 0.3, z * 0.3) * 0.12 * Math.min(1, over / 3) : 0);
        this.heights[id] = lerp(road, hill, smoothstep(near.hw + 9, near.hw + 27, au));
      }
    }
  }

  /** Genaue Projektion auf die Mittellinie in der Nähe von Sample i. */
  private project(x: number, z: number, i: number) {
    const p = this.samples[i];
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const dx = x - p.x, dz = z - p.z;
    const along = dx * fx + dz * fz;
    const u = dx * fz - dz * fx;
    const s = clamp(p.s + along, 0, this.samples.length - 1);
    const q = this.at(s);
    return { s, u, y: q.y, hw: q.hw };
  }

  /** Interpolierter Punkt auf der Mittellinie. */
  at(s: number): Sample {
    const f = clamp(s, 0, this.samples.length - 1.001);
    const i = Math.floor(f), t = f - i;
    const a = this.samples[i], b = this.samples[i + 1];
    return {
      x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t),
      heading: lerp(a.heading, b.heading, t), s: f, hw: lerp(a.hw, b.hw, t), curv: lerp(a.curv, b.curv, t),
    };
  }

  /** Weltposition zu (s, u). */
  pos(s: number, u: number) {
    const p = this.at(s);
    const x = p.x + Math.cos(p.heading) * u, z = p.z - Math.sin(p.heading) * u;
    return { x, y: this.heightAt(x, z), z, heading: p.heading };
  }

  /**
   * Wo auf der Strecke ist (x,z)? Sucht um hint herum, damit man beim
   * Verlassen der Straße nicht auf einen anderen Streckenteil "springt".
   */
  locate(x: number, z: number, hint = -1): Where {
    const n = this.samples.length;
    let lo = 0, hi = n - 1;
    if (hint >= 0) { lo = Math.max(0, Math.floor(hint) - 25); hi = Math.min(n - 1, Math.floor(hint) + 40); }
    let bi = lo, bd = Infinity;
    for (let i = lo; i <= hi; i++) {
      const p = this.samples[i];
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    const q = this.project(x, z, bi);
    const p = this.at(q.s);
    return { s: q.s, u: q.u, hw: q.hw, heading: p.heading, curv: p.curv, onRoad: Math.abs(q.u) < q.hw + 0.4 };
  }

  /** Höhe exakt wie das Dreiecksnetz (gleiche Diagonale wie Grafik/Rapier). */
  heightAt(x: number, z: number) {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 1.001);
    const fz = clamp((z - this.z0) / CELL, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const h = this.heights, nx = this.nx, k = j * nx + i;
    const h00 = h[k], h10 = h[k + 1], h01 = h[k + nx], h11 = h[k + nx + 1];
    return u + v < 1
      ? h00 + (h10 - h00) * u + (h01 - h00) * v
      : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
}

function blur(a: number[], r: number) {
  const out = new Array<number>(a.length);
  let sum = 0;
  const at = (i: number) => a[clamp(i, 0, a.length - 1)];
  for (let i = -r; i <= r; i++) sum += at(i);
  for (let i = 0; i < a.length; i++) {
    out[i] = sum / (2 * r + 1);
    sum += at(i + r + 1) - at(i - r);
  }
  return out;
}
