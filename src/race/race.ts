import { clamp, damp, lerp } from '../core/math';
import { Kart, type KartInput } from '../physics/kart';
import { DEFAULT_TUNING, type Tuning } from '../physics/tuning';
import { DT, PhysicsWorld } from '../physics/world';
import type { Track } from '../track/track';
import { AiDriver } from './aiDriver';
import { Chickens } from './chickens';
import { PERSONAS, PLAYER_LOOK, type Look, type Persona } from './personas';

export interface Racer {
  name: string;
  look: Look;
  kart: Kart;
  persona: Persona | null;
  ai: AiDriver | null;
  /** Zielzeit in s, sonst null */
  time: number | null;
  place: number;
  runoutU: number;
}

export type RaceEvent =
  | { type: 'pass'; by: Racer; of: Racer }
  | { type: 'finish'; racer: Racer };

/** Startplätze: der Spieler startet hinten und muss sich vorkämpfen. */
const GRID = [[0, 2.3], [2.4, -2.3], [7, 2.3], [9.4, -2.3], [14, 2.3], [16.4, -2.3]];

/** Komplette Rennlogik ohne Grafik – läuft genauso in den automatischen Tests. */
export class Race {
  readonly pw: PhysicsWorld;
  readonly racers: Racer[] = [];
  readonly player: Racer;
  readonly chickens: Chickens;
  readonly karts: Kart[];
  time = 0;
  running = false;
  events: RaceEvent[] = [];
  /** Tempofaktor aller Gegner (steigt mit dem Ausbau des Spielers) */
  rivalPace = 1;
  private run = 1;

  constructor(readonly track: Track, playerTune: Tuning, opponents: boolean) {
    this.pw = new PhysicsWorld(track, playerTune.gravity);
    this.player = { name: 'Du', look: PLAYER_LOOK, kart: new Kart(this.pw.world, track, playerTune), persona: null, ai: null, time: null, place: 1, runoutU: 0 };
    this.racers.push(this.player);
    if (opponents) for (const p of PERSONAS) {
      const kart = new Kart(this.pw.world, track, { ...DEFAULT_TUNING, wobble: 1.1 });
      kart.extra = p.look.extra;
      this.racers.push({ name: p.name, look: p.look, kart, persona: p, ai: null, time: null, place: 1, runoutU: 0 });
    }
    this.karts = this.racers.map((r) => r.kart);
    this.chickens = new Chickens(track);
    this.reset();
  }

  /** Alles auf Anfang. */
  reset() {
    this.pw.resetProps();
    this.chickens.reset();
    this.time = 0; this.running = false; this.events = []; this.run++;
    const n = this.racers.length;
    this.racers.forEach((r, i) => {
      const slot = n === 1 ? null : GRID[(i + n - 1) % n];
      r.kart.frozen = true; r.kart.events = []; r.kart.pace = 1;
      r.kart.refillExtra();
      r.kart.placeAt(this.track.def.startS - (slot ? slot[0] : 0), slot ? slot[1] : 0, 0);
      r.time = null; r.place = slot ? ((i + n - 1) % n) + 1 : 1;
      r.runoutU = (i - (n - 1) / 2) * 2.2;
      r.ai = r.persona ? new AiDriver(r.kart, this.track, r.persona, this.run * 97 + i * 13) : null;
    });
  }

  go() { this.running = true; for (const k of this.karts) k.frozen = false; }

  /** Reihenfolge: erst Zieleinlauf, dann Streckenmeter. */
  get order() { return [...this.racers].sort((a, b) => a.place - b.place); }
  get allDone() { return this.racers.every((r) => r.time !== null); }

  step(input: KartInput) {
    const { finishS, startS } = this.track.def;
    const g = this.player.kart.tune.gravity;
    if (this.pw.world.gravity.y !== -g) {
      // Regler „Sprünge“ gilt für alle, sonst passen die Federn nicht zur Welt
      this.pw.world.gravity = { x: 0, y: -g, z: 0 };
      for (const k of this.karts) k.tune.gravity = g;
    }
    this.updateDraft();
    const me = this.player.kart;
    for (const r of this.racers) {
      const k = r.kart;
      let i: KartInput;
      if (r.time !== null) i = this.runout(r);
      else if (r.ai) {
        i = r.ai.read(this.karts, this.pw.props);
        // sanfter Ausgleich: weit vorn etwas langsamer, weit hinten etwas schneller
        const gap = this.player.time === null ? k.where.s - me.where.s : 0;
        const rubber = 1 - clamp(gap / 130, -1, 1) * (gap > 0 ? 0.1 : 0.05);
        const t = clamp((k.where.s - startS) / (finishS - startS), 0, 1);
        k.pace = lerp(k.pace, r.persona!.pace * this.rivalPace * (this.track.def.level ?? 1) * rubber * (r.persona!.mood?.(t) ?? 1), damp(1.5, DT));
      } else i = input;
      this.pw.armSigns(k.pos);
      k.preStep(i);
    }
    this.pw.world.step();
    for (const k of this.karts) k.postStep();
    this.chickens.step(this.karts);
    if (!this.running) return;
    this.time += DT;
    for (const r of this.racers) if (r.time === null && r.kart.where.s >= finishS) { r.time = this.time; this.events.push({ type: 'finish', racer: r }); }
    this.updatePlaces();
  }

  private runout(r: Racer): KartInput {
    const k = r.kart, end = this.track.def.finishS + 45 + r.place * 6;
    if (k.speed < 2.5 && k.where.s > end - 25) k.frozen = true;
    const p = this.track.pos(k.where.s + 9, r.runoutU);
    const want = Math.atan2(p.x - k.pos.x, p.z - k.pos.z), dir = Math.atan2(k.fwd.x, k.fwd.z);
    let e = want - dir; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    // so bremsen, dass jeder an seinem Parkplatz zum Stehen kommt
    const vOk = Math.sqrt(Math.max(4, 2 * 7 * (end - k.where.s)));
    return { steer: clamp(-e * 2.5, -1, 1), brake: k.speed > vOk, drift: false };
  }

  private updatePlaces() {
    const score = (r: Racer) => (r.time !== null ? 1e6 - r.time : r.kart.where.s);
    const sorted = [...this.racers].sort((a, b) => score(b) - score(a));
    sorted.forEach((r, i) => {
      const np = i + 1;
      if (np < r.place && this.time > 3 && r.time === null) {
        const of = this.racers.find((o) => o !== r && o.place === np);
        // nur echte Überholmanöver in der Nähe melden
        if (of && Math.abs(of.kart.where.s - r.kart.where.s) < 6) this.events.push({ type: 'pass', by: r, of });
      }
    });
    sorted.forEach((r, i) => { r.place = i + 1; });
  }

  /** Windschatten: dicht und mittig hinter einer schnellen Kiste. */
  private updateDraft() {
    for (const k of this.karts) {
      let best = 0;
      if (k.speed > 9 && k.grounded) for (const o of this.karts) {
        if (o === k || o.speed < 9) continue;
        const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
        const h = Math.hypot(k.vel.x, k.vel.z) || 1, fx = k.vel.x / h, fz = k.vel.z / h;
        const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead < 2 || ahead > 15 || side > 1.7) continue;
        best = Math.max(best, clamp((15 - ahead) / 6, 0, 1) * clamp((1.7 - side) / 0.7, 0, 1));
      }
      k.draft += (best - k.draft) * damp(best > k.draft ? 1.8 : 3.5, DT);
      if (k.draft < 0.01) k.draft = 0;
    }
  }

  dispose() { this.pw.world.free(); }
}
