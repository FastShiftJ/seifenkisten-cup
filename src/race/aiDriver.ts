import { clamp, damp, lerp, noise2, rng, wrapAngle } from '../core/math';
import type { Kart, KartInput } from '../physics/kart';
import type { PropBody } from '../physics/world';
import type { Track } from '../track/track';
import { DT } from '../physics/world';
import type { Persona } from './personas';

/** Fährt eine Kiste über dieselbe Eingabe wie der Spieler: lenken, bremsen, driften. */
export class AiDriver {
  private rand: () => number;
  private t = 0;
  private lane = 0;
  private dodge = 0;
  private slipT = 0;
  private slipDir = 0;
  private stuckT = 0;
  private wantCut = new Map<number, boolean>();
  private driftPlan = 0;     // Streckenmeter der zuletzt entschiedenen Kurve
  private driftYes = false;
  private driftFor = 0;
  private lastFoam = -999;

  constructor(private kart: Kart, private track: Track, readonly p: Persona, private seed: number) {
    this.rand = rng(seed);
    this.lane = p.lane * 2;
  }

  read(others: Kart[], props: PropBody[]): KartInput {
    const { kart: k, track, p } = this;
    this.t += DT;
    const w = k.where, v = Math.max(k.speed, 4);

    // --- Weg wählen: Abkürzung ja/nein, einmal je Abzweig entschieden
    let branch = w.branch, d = w.d;
    if (branch < 0) {
      track.cuts.forEach((c, i) => {
        const ahead = c.def.from - w.s;
        if (ahead > 45 || ahead < -10) return;
        if (!this.wantCut.has(i)) this.wantCut.set(i, this.rand() < p.cut);
        if (this.wantCut.get(i) && ahead < 14) { branch = i; d = -ahead; }
      });
      if (branch >= 0 && w.s > track.cuts[branch].def.from + 10) branch = -1;
    }
    const at = (x: number) => (branch >= 0 && x < 0 ? track.at(track.cuts[branch].def.from + x) : track.along(branch, x));

    // --- Ideallinie: vor der Kurve außen, im Scheitel innen
    const near = at(d + v * 0.5), far = at(d + v * 1.5);
    const room = near.hw - 1.4;
    let u = clamp(near.curv * 85 - far.curv * 22, -1, 1) * room * 0.72 + p.lane * 1.1;
    u += noise2(this.t * 0.55, this.seed) * p.weave * 2.2;

    // --- Hindernisse und andere Kisten
    const fx = Math.sin(w.heading), fz = Math.cos(w.heading);
    let push = 0;
    for (const o of props) {
      if (o.def.kind === 'sign' || o.def.kind === 'cone' || (o.def.kind === 'ramp' && (branch >= 0 || o.def.w! > 7))) continue;
      const q = o.body.translation(), dx = q.x - k.pos.x, dz = q.z - k.pos.z, ahead = dx * fx + dz * fz;
      if (ahead < 1 || ahead > 8 + v * 0.9) continue;
      const oh = at(d + ahead).heading;
      const ou = w.u + dx * Math.cos(oh) - dz * Math.sin(oh) + this.bendComp(d, ahead, at);
      const wide = o.def.kind === 'ramp' ? o.def.w! / 2 + 0.7 : 1.9;
      if (o.def.kind === 'ramp') {
        // Rampen mittig nehmen oder klar daran vorbei
        if (Math.abs(ou - u) < wide * 0.75) u = lerp(u, ou, 0.7);
        else if (Math.abs(ou - u) < wide) push += Math.sign(u - ou) * 1.4;
        continue;
      }
      const gap = u + push - ou;
      if (Math.abs(gap) < wide) {
        const side = Math.abs(ou) > 0.8 ? -Math.sign(ou) : Math.sign(gap || 1);
        push += (side * wide - gap) * clamp(1.4 - ahead / (8 + v * 0.9), 0.4, 1);
      }
    }
    for (const o of others) {
      if (o === k || o.ghost > 0) continue;
      const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
      const ahead = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (Math.abs(ahead) < 3.2 && Math.abs(side) < 3.6 && Math.abs(side) > 0.6) {
        // nebeneinander: Rempler zieht rüber, alle anderen halten Abstand
        push += p.bully > 0.5 ? Math.sign(side) * 2.2 * p.bully : -Math.sign(side) * (3.6 - Math.abs(side)) * 0.5;
      } else if (ahead > 2 && ahead < 11 && Math.abs(side) < 1.5 && k.speed > o.speed + 0.8) {
        // Windschatten nutzen, dann ausscheren
        push += (side > 0 ? -1 : 1) * (ahead < 7 ? 2.4 : 0.6);
      }
    }
    this.dodge = lerp(this.dodge, clamp(push, -5, 5), damp(6, DT));

    // --- kleine Fahrfehler
    if (this.slipT > 0) this.slipT -= DT;
    else if (this.rand() < (p.slips / 60) * DT) { this.slipT = 0.5 + this.rand() * 0.5; this.slipDir = this.rand() < 0.5 ? -1 : 1; }

    this.lane = lerp(this.lane, clamp(u + this.dodge, -room, room), damp(3.2, DT));
    const look = 4.5 + v * 0.5;
    const tp = at(d + look);
    const tx = tp.x + Math.cos(tp.heading) * this.lane, tz = tp.z - Math.sin(tp.heading) * this.lane;
    const want = Math.atan2(tx - k.pos.x, tz - k.pos.z);
    const dir = k.speed > 5 ? Math.atan2(k.vel.x, k.vel.z) : Math.atan2(k.fwd.x, k.fwd.z);
    const err = wrapAngle(want - dir);

    // --- Tempo und Drift
    const c1 = Math.abs(near.curv), c2 = Math.abs(at(d + v * 0.95).curv);
    if (c2 > 0.03 && Math.abs(w.s - this.driftPlan) > 60) { this.driftPlan = w.s; this.driftYes = this.rand() < p.drift; }
    let drift = false;
    if (this.driftYes && k.grounded && w.onRoad) {
      drift = k.drifting ? c1 > 0.014 && Math.abs(w.u) < w.hw - 0.4 : c1 > 0.03 && v > 11 && Math.sign(err) === Math.sign(near.curv);
    }
    this.driftFor = k.drifting ? this.driftFor + DT : 0;
    if (this.driftFor > 2.2) drift = false;
    const lim = Math.sqrt((k.tune.steerG * 0.92 * track.gripScale) / Math.max(c2, c1 * 0.85, 0.004)) * p.nerve * (drift ? 1.1 : 1);
    let steer = clamp(-err * 3.4, -1, 1);
    if (drift && !k.drifting) steer = -Math.sign(near.curv) * Math.max(0.4, Math.abs(steer));
    if (this.slipT > 0) steer = clamp(steer * 0.4 + this.slipDir * 0.45, -1, 1);

    // --- festgefahren?
    this.stuckT = !k.frozen && k.speed < 2 ? this.stuckT + DT : 0;
    if (this.stuckT > 2.5) { this.stuckT = 0; k.respawn(); }

    // --- Extra: Segel und Feuerlöscher auf Geraden
    const straight = c1 < 0.008 && c2 < 0.012 && Math.abs(at(d + v * 1.6).curv) < 0.02 && w.onRoad && !k.drifting && v > 9;
    let extra = false;
    if (k.extra === 'sail') extra = straight && (k.sailing || k.wind > 0.6);
    else if (k.extra === 'foam') extra = straight && k.foamTime <= 0 && w.s - this.lastFoam > 220 && w.s > 60;
    if (extra && k.extra === 'foam') this.lastFoam = w.s;

    return { steer, brake: v > lim * 1.07 && k.grounded && this.slipT <= 0 && !k.sailing, drift, extra };
  }

  /** Seitlicher Versatz der gekrümmten Strecke gegenüber der Geraden voraus. */
  private bendComp(d: number, ahead: number, at: (x: number) => { x: number; z: number; heading: number }) {
    const q = at(d + ahead), p = at(d);
    const dx = q.x - p.x, dz = q.z - p.z;
    return -(dx * Math.cos(q.heading) - dz * Math.sin(q.heading));
  }
}
