import { clamp, rng } from '../core/math';
import type { Kart } from '../physics/kart';
import { DT } from '../physics/world';
import type { Track } from '../track/track';

export interface Chicken {
  x: number; y: number; z: number;
  yaw: number;
  /** 0 picken, 1 rennen, 2 fliegen */
  mode: 0 | 1 | 2;
  vx: number; vy: number; vz: number;
  t: number;
  phase: number;
  spin: number;
  home: { x: number; z: number; yaw: number };
  brown: boolean;
}

/** Hühner picken auf der Straße, fliehen vor Kisten und fliegen – unverletzt – beiseite. */
export class Chickens {
  readonly list: Chicken[] = [];
  onHit: (c: Chicken, k: Kart) => void = () => {};
  onScare: (c: Chicken) => void = () => {};
  private r = rng(77);

  constructor(private track: Track) {
    for (const f of track.def.flocks ?? []) for (let i = 0; i < f.n; i++) {
      const p = track.pos(f.s + (this.r() - 0.5) * f.spread * 2.4, f.u + (this.r() - 0.5) * f.spread * 1.8);
      const yaw = this.r() * 6.28;
      this.list.push({ x: p.x, y: p.y, z: p.z, yaw, mode: 0, vx: 0, vy: 0, vz: 0, t: 0, phase: this.r() * 10, spin: 0, home: { x: p.x, z: p.z, yaw }, brown: this.r() < 0.35 });
    }
  }

  reset() {
    for (const c of this.list) {
      c.x = c.home.x; c.z = c.home.z; c.y = this.track.heightAt(c.x, c.z); c.yaw = c.home.yaw;
      c.mode = 0; c.vx = c.vy = c.vz = c.t = c.spin = 0;
    }
  }

  step(karts: Kart[]) {
    for (const c of this.list) {
      c.phase += DT;
      c.t = Math.max(0, c.t - DT);
      for (const k of karts) {
        const dx = c.x - k.pos.x, dz = c.z - k.pos.z, d = Math.hypot(dx, dz);
        if (d > 16 || k.speed < 2) continue;
        const ahead = dx * k.fwd.x + dz * k.fwd.z, side = dx * k.fwd.z - dz * k.fwd.x;
        if (c.mode < 2 && Math.abs(side) < 0.95 && ahead > -1.2 && ahead < 1.5 && Math.abs(k.pos.y - c.y) < 1.3) {
          // Treffer: großer Flatterbogen, die Kiste wird nur minimal gebremst
          c.mode = 2; c.t = 0;
          const s = Math.sign(side || 1);
          c.vx = k.vel.x * 0.55 + k.fwd.z * s * 5; c.vz = k.vel.z * 0.55 - k.fwd.x * s * 5; c.vy = 7 + this.r() * 3;
          const v = k.body.linvel();
          k.body.setLinvel({ x: v.x * 0.965, y: v.y, z: v.z * 0.965 }, true);
          this.onHit(c, k);
          break;
        }
        if (c.mode === 0 && ahead > 0 && ahead < 3 + k.speed * 0.42 && Math.abs(side) < 3.4) {
          // zur Seite wegrennen; manche entscheiden sich falsch
          const s = Math.sign(side || 1) * (this.r() < 0.16 ? -1 : 1), run = 4.6 + this.r() * 2.4;
          c.mode = 1; c.t = 0.9 + this.r() * 0.8;
          c.vx = k.fwd.z * s * run + k.fwd.x * 2.5; c.vz = -k.fwd.x * s * run + k.fwd.z * 2.5;
          this.onScare(c);
        }
      }
      if (c.mode === 1) {
        c.x += c.vx * DT; c.z += c.vz * DT;
        c.yaw = Math.atan2(c.vx, c.vz);
        if (c.t <= 0) c.mode = 0;
        c.y = this.track.heightAt(c.x, c.z);
      } else if (c.mode === 2) {
        c.vy -= (c.vy > 0 ? 14 : 5) * DT; // abwärts flattern sie gebremst
        c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT;
        c.vx *= 0.985; c.vz *= 0.985;
        c.spin += DT * clamp(c.vy + 4, 0, 9);
        const g = this.track.heightAt(c.x, c.z);
        if (c.y <= g && c.vy < 0) { c.y = g; c.mode = 1; c.t = 1.2; c.spin = 0; const h = Math.hypot(c.vx, c.vz) || 1; c.vx *= 5 / h; c.vz *= 5 / h; }
      }
    }
  }
}
