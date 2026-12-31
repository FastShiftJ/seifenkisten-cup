import { clamp, lerp, noise2, rng, smoothstep, wrapAngle } from '../core/math';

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
  /** Nummer der Abkürzung; s zählt dann entlang der Abkürzung */
  cut?: number;
  /** nur Rampen */
  w?: number; l?: number; h?: number;
}

/** Abkürzung: schmaler Pfad, der die Strecke bei `from` verlässt und bei `to` wieder trifft. */
export interface CutDef {
  from: number; to: number;
  /** seitlicher Versatz an Abzweig und Einmündung (+ = links) */
  u0: number; u1: number;
  width: number;
  /** wie weit der Pfad der Straße an den Enden folgt (m) */
  t0?: number; t1?: number;
}
export interface FlockDef { s: number; u: number; n: number; spread: number }
export interface BarnDef { s: number; u: number; yaw: number }
export type PatchKind = 'ice' | 'sand';
/** Glatteis oder Treibsand: Ellipse auf der Straße */
export interface PatchDef { kind: PatchKind; s: number; u: number; len: number; w: number }
export type ThemeId = 'farm' | 'canyon' | 'snow';

export interface TrackDef {
  id: string;
  name: string;
  seed: number;
  startHeight: number;
  startS: number;
  finishS: number;
  segments: Segment[];
  props: PropDef[];
  cuts?: CutDef[];
  /** Hühnerscharen */
  flocks?: FlockDef[];
  barns?: BarnDef[];
  patches?: PatchDef[];
  theme?: ThemeId;
  /** Bodenhaftung der ganzen Strecke (Schnee < 1) */
  grip?: number;
  /** Tempofaktor der Gegner */
  level?: number;
  blurb?: string;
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
  /** -1 = Hauptstrecke, sonst Nummer der Abkürzung */
  branch: number;
  /** Meter entlang des aktuellen Wegs (auf der Hauptstrecke = s) */
  d: number;
}

export interface Cut { def: CutDef; samples: Sample[]; length: number }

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
  /** Abstand zum Rand der nächsten Abkürzung (negativ = darauf) */
  readonly cutEdge: Float32Array;
  readonly cuts: Cut[] = [];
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
    this.cutEdge = new Float32Array(n).fill(99);
    for (const c of def.cuts ?? []) this.cuts.push(this.buildCut(c));
    this.buildTerrain();
    for (const c of this.cuts) this.carveCut(c);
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
      if (this.cutEdge[id] < 4 || (this.def.barns ?? []).some((b) => { const q = this.at(b.s); return Math.hypot(q.x + Math.cos(q.heading) * b.u - x, q.z - Math.sin(q.heading) * b.u - z) < 11; })) continue;
      if (gap < 9 || (gap > 60 && r() < 0.5) || pick > (this.def.theme === 'canyon' ? 0.2 : 0.33) + dense * (this.def.theme === 'canyon' ? 0.2 : 0.35)) continue;
      const d = { x, y: this.heightAt(x, z) - 0.15, z, size, yaw };
      if (pick < 0.035) this.rocks.push(d);
      else if (dense + r() * 0.5 > 0.2) this.pines.push(d);
      else this.trees.push(d);
    }
    for (let s = 30; s < this.length - 30; s += 8) {
      const p = this.at(s);
      if (Math.abs(p.curv) < 0.026) continue;
      const out = -Math.sign(p.curv);
      const q = this.pos(s, out * (p.hw + 3.6));
      if (this.cutEdge[this.cell(q.x, q.z)] < 3) continue;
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

  /** Rasterindex zu einer Weltposition. */
  cell(x: number, z: number) {
    const i = clamp(Math.round((x - this.x0) / CELL), 0, this.nx - 1), j = clamp(Math.round((z - this.z0) / CELL), 0, this.nz - 1);
    return j * this.nx + i;
  }

  /** Hermite-Kurve zwischen zwei Punkten der Strecke, in 1-m-Schritten. */
  private buildCut(def: CutDef): Cut {
    const a = this.at(def.from), b = this.at(def.to);
    const ax = a.x + Math.cos(a.heading) * def.u0, az = a.z - Math.sin(a.heading) * def.u0;
    const bx = b.x + Math.cos(b.heading) * def.u1, bz = b.z - Math.sin(b.heading) * def.u1;
    const L = Math.hypot(bx - ax, bz - az), k0 = def.t0 ?? L, k1 = def.t1 ?? L;
    const raw: { x: number; z: number }[] = [];
    for (let i = 0; i <= 400; i++) {
      const t = i / 400, t2 = t * t, t3 = t2 * t;
      const h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
      raw.push({
        x: h0 * ax + h1 * k0 * Math.sin(a.heading) + h2 * bx + h3 * k1 * Math.sin(b.heading),
        z: h0 * az + h1 * k0 * Math.cos(a.heading) + h2 * bz + h3 * k1 * Math.cos(b.heading),
      });
    }
    const pts = [raw[0]];
    let need = 1;
    for (let i = 1; i < raw.length; i++) {
      let p = raw[i - 1];
      const q = raw[i];
      let d = Math.hypot(q.x - p.x, q.z - p.z);
      while (d >= need) {
        const f = need / d;
        p = { x: lerp(p.x, q.x, f), z: lerp(p.z, q.z, f) };
        pts.push(p); d -= need; need = 1;
      }
      need -= d;
    }
    const n = pts.length, samples: Sample[] = [];
    for (let i = 0; i < n; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)];
      let heading = Math.atan2(q.x - p.x, q.z - p.z);
      if (i) heading = samples[i - 1].heading + wrapAngle(heading - samples[i - 1].heading);
      const t = i / (n - 1);
      samples.push({ x: pts[i].x, z: pts[i].z, y: lerp(a.y, b.y, t), heading, s: lerp(def.from, def.to, t), hw: def.width / 2, curv: 0 });
    }
    for (let i = 1; i < n - 1; i++) samples[i].curv = (samples[i + 1].heading - samples[i - 1].heading) / 2;
    return { def, samples, length: n - 1 };
  }

  private carveCut(c: Cut) {
    const R = 24, r = Math.ceil(R / CELL), near = new Map<number, { d: number; y: number }>();
    for (const p of c.samples) {
      const ci = Math.round((p.x - this.x0) / CELL), cj = Math.round((p.z - this.z0) / CELL);
      for (let j = Math.max(0, cj - r); j <= Math.min(this.nz - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(this.nx - 1, ci + r); i++) {
        const d = Math.hypot(this.x0 + i * CELL - p.x, this.z0 + j * CELL - p.z), id = j * this.nx + i, o = near.get(id);
        if (!o || d < o.d) near.set(id, { d, y: p.y });
      }
    }
    const hw = c.def.width / 2;
    for (const [id, { d, y }] of near) {
      this.cutEdge[id] = Math.min(this.cutEdge[id], d - hw);
      const over = Math.max(0, d - hw - 0.6);
      const guard = smoothstep(this.halfW[id] + 0.3, this.halfW[id] + 5, Math.abs(this.latU[id]));
      const w = (1 - smoothstep(hw + 3, hw + 16, d)) * guard;
      this.heights[id] = lerp(this.heights[id], y + Math.min(5, 0.06 * over * over), w);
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
  pos(s: number, u: number, branch = -1) {
    const p = this.along(branch, s);
    const x = p.x + Math.cos(p.heading) * u, z = p.z - Math.sin(p.heading) * u;
    return { x, y: this.heightAt(x, z), z, heading: p.heading };
  }

  get gripScale() { return this.def.grip ?? 1; }

  /** Glatteis/Treibsand unter dieser Stelle? */
  patchAt(w: Where): PatchKind | null {
    if (w.branch >= 0 || !this.def.patches) return null;
    for (const p of this.def.patches) {
      const a = (w.s - p.s) / (p.len / 2), b = (w.u - p.u) / (p.w / 2);
      if (a * a + b * b < 1) return p.kind;
    }
    return null;
  }

  /** Punkt d Meter entlang eines Wegs. Hinter dem Ende einer Abkürzung geht es auf der Strecke weiter. */
  along(branch: number, d: number): Sample {
    if (branch < 0) return this.at(d);
    const c = this.cuts[branch];
    if (d >= c.length) return this.at(c.def.to + d - c.length);
    const f = Math.max(0, d), i = Math.min(Math.floor(f), c.length - 1), t = f - i;
    const a = c.samples[i], b = c.samples[i + 1];
    return {
      x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), heading: lerp(a.heading, b.heading, t),
      s: lerp(a.s, b.s, t), hw: a.hw, curv: lerp(a.curv, b.curv, t),
    };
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
    const main: Where = { s: q.s, u: q.u, hw: q.hw, heading: p.heading, curv: p.curv, onRoad: Math.abs(q.u) < q.hw + 0.4, branch: -1, d: q.s };
    if (main.onRoad) return main;
    let out = main, gap = Math.abs(q.u) - q.hw;
    this.cuts.forEach((c, k) => {
      if (hint >= 0 && (hint < c.def.from - 20 || hint > c.def.to + 20)) return;
      let ci = 0, cd = Infinity;
      for (let i = 0; i < c.samples.length; i++) {
        const d = (x - c.samples[i].x) ** 2 + (z - c.samples[i].z) ** 2;
        if (d < cd) { cd = d; ci = i; }
      }
      const a = c.samples[ci], g = Math.sqrt(cd) - a.hw;
      if (g >= gap) return;
      gap = g;
      const u = (x - a.x) * Math.cos(a.heading) - (z - a.z) * Math.sin(a.heading);
      out = { s: a.s, u, hw: a.hw, heading: a.heading, curv: a.curv, onRoad: g < 0.4, branch: k, d: ci };
    });
    return out;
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
