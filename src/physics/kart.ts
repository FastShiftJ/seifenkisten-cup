import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import type { Track, Where } from '../track/track';
import type { Tuning } from './tuning';
import { DT, GROUPS } from './world';

export interface KartInput {
  /** -1 = links, +1 = rechts */
  steer: number;
  brake: boolean;
  drift: boolean;
  /** Segel hissen / Feuerlöscher zünden */
  extra?: boolean;
}

export type ExtraKind = 'none' | 'sail' | 'foam';
export const FOAM_SHOTS = 3;

export interface Wheel {
  readonly mount: Vector3;
  readonly front: boolean;
  grounded: boolean;
  compress: number;
  /** Abstand Aufhängung -> Radmitte, für die Grafik */
  drop: number;
  spin: number;
}

export type KartEvent =
  | { type: 'crash'; force: number; dir: Vector3 }
  | { type: 'land'; force: number; air: number }
  | { type: 'boost'; level: number }
  | { type: 'driftStart' }
  | { type: 'foam' }
  | { type: 'sail'; on: boolean }
  | { type: 'respawn' };

export const WHEEL_R = 0.34;
const REST = 0.36;
const BASE_MASS = 170;
const HALF = { x: 0.52, y: 0.26, z: 0.98 };
/** Driftzeit bis Stufe 1 / 2 */
export const DRIFT_T = [0.65, 1.6];

const _o = new Vector3(), _d = new Vector3(), _v = new Vector3(), _r = new Vector3();
const _q = new Quaternion(), _t = new Vector3();

export class Kart {
  readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  readonly wheels: Wheel[];

  // Zustand (Welt)
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  readonly prevPos = new Vector3();
  readonly prevQuat = new Quaternion();
  readonly vel = new Vector3();
  readonly ang = new Vector3();
  readonly up = new Vector3(0, 1, 0);
  readonly fwd = new Vector3(0, 0, 1);
  readonly normal = new Vector3(0, 1, 0);

  steer = 0;
  speed = 0;          // vorwärts, m/s
  slip = 0;           // seitlich, m/s
  grounded = false;
  airTime = 0;
  drifting = 0;       // -1 rechts, +1 links, 0 = kein Drift
  driftTime = 0;
  boostTime = 0;
  pushing = false;    // Fahrer schiebt mit den Füßen an
  frozen = true;      // vor dem Start
  /** 0..1 Windschatten, von der Rennlogik gesetzt */
  draft = 0;
  /** Tempofaktor für Gegner (1 = wie der Spieler) */
  pace = 1;
  /** Sekunden ohne Zusammenstoß mit anderen Kisten */
  ghost = 0;
  mass = BASE_MASS;
  /** 0..1 Anteil des Wiesen-Nachteils, den die Räder schlucken */
  offroad = 0;
  extra: ExtraKind = 'none';
  /** Feuerlöscher: Schüsse; Segel: Wind 0..1 */
  shots = FOAM_SHOTS;
  wind = 1;
  foamTime = 0;
  sailing = false;
  onIce = false;
  private extraHeld = false;
  where: Where;
  /** Querbeschleunigung für das Wackeln */
  readonly accel = new Vector3();
  events: KartEvent[] = [];

  private stun = 0;
  private stuck = 0;
  private hitSteps = 0;
  private readonly hitSum = new Vector3();
  private readonly preVel = new Vector3();

  constructor(private world: RAPIER.World, private track: Track, public tune: Tuning) {
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false),
    );
    this.setMass(BASE_MASS);
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(HALF.x, HALF.y - 0.1, HALF.z - 0.1, 0.1)
        .setDensity(0).setFriction(0.12).setRestitution(0.25).setCollisionGroups(GROUPS.kart),
      this.body,
    );
    const w = (x: number, z: number): Wheel => ({
      mount: new Vector3(x, 0.02, z), front: z > 0, grounded: false, compress: 0, drop: REST, spin: 0,
    });
    this.wheels = [w(0.62, 0.78), w(-0.62, 0.78), w(0.62, -0.78), w(-0.62, -0.78)];
    this.where = track.locate(0, 0);
    this.placeAt(track.def.startS, 0, 0);
  }

  /** Schwerere Kisten schieben mehr, rollen aber träger an. */
  setMass(kg: number) {
    this.mass = kg;
    const k = kg / BASE_MASS;
    this.body.setAdditionalMassProperties(kg, { x: 0, y: -0.12, z: 0 }, { x: 75 * k, y: 85 * k, z: 42 * k }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }

  placeAt(s: number, u: number, speed: number, branch = -1) {
    const p = this.track.pos(s, u, branch);
    const ahead = this.track.pos(s + 1.5, u, branch), behind = this.track.pos(s - 1.5, u, branch);
    const f = _v.set(ahead.x - behind.x, ahead.y - behind.y, ahead.z - behind.z).normalize();
    const pitch = -Math.asin(clamp(f.y, -1, 1));
    _q.setFromAxisAngle(_t.set(0, 1, 0), p.heading).multiply(new Quaternion().setFromAxisAngle(_t.set(1, 0, 0), pitch));
    this.body.setTranslation({ x: p.x, y: p.y + REST + WHEEL_R - 0.1, z: p.z }, true);
    this.body.setRotation(_q, true);
    this.body.setLinvel({ x: f.x * speed, y: f.y * speed, z: f.z * speed }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.drifting = this.driftTime = this.boostTime = this.stun = this.stuck = this.airTime = this.steer = this.hitSteps = 0;
    for (const w of this.wheels) w.compress = 0;
    this.draft = this.ghost = 0;
    this.where = this.track.locate(p.x, p.z, this.track.along(branch, s).s);
    this.read();
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    this.preVel.copy(this.vel);
  }

  respawn() {
    const w = this.where;
    if (w.branch >= 0) this.placeAt(Math.max(2, w.d - 4), 0, 7, w.branch);
    else this.placeAt(clamp(w.s - 4, this.track.def.startS, this.track.length - 30), 0, 7);
    this.ghost = 1.6;
    this.events.push({ type: 'respawn' });
  }

  private read() {
    const p = this.body.translation(), q = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel();
    this.pos.set(p.x, p.y, p.z);
    this.quat.set(q.x, q.y, q.z, q.w);
    this.vel.set(v.x, v.y, v.z);
    this.ang.set(w.x, w.y, w.z);
    this.up.set(0, 1, 0).applyQuaternion(this.quat);
    this.fwd.set(0, 0, 1).applyQuaternion(this.quat);
  }

  /** Vor world.step(): Federn, Reifen, Lenkung. */
  preStep(input: KartInput) {
    const t = this.tune, dt = DT;
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);

    this.steer = lerp(this.steer, clamp(input.steer, -1, 1), damp(t.steerResponse * 1.3, dt));
    this.stun = Math.max(0, this.stun - dt);
    const g = this.ghost > 0 ? GROUPS.ghost : GROUPS.kart;
    if (this.collider.collisionGroups() !== g) this.collider.setCollisionGroups(g);
    this.ghost = Math.max(0, this.ghost - dt);

    this.updateExtra(!!input.extra, dt);
    const contacts = this.suspension(dt);
    const wasGrounded = this.grounded;
    this.grounded = contacts >= 2;

    const v = this.vel, w = this.ang;
    if (this.grounded) {
      if (!wasGrounded) {
        if (this.airTime > 0.25) this.events.push({ type: 'land', force: Math.max(0, -this.vel.dot(this.normal)), air: this.airTime });
        this.airTime = 0;
      }
      this.drive(input, dt);
    } else {
      this.airTime += dt;
      this.pushing = false;
      this.air(dt);
    }

    this.body.setLinvel(v, true);
    this.body.setAngvel(w, true);
    this.preVel.copy(v);
  }

  private updateExtra(on: boolean, dt: number) {
    const press = on && !this.extraHeld;
    this.extraHeld = on;
    this.foamTime = Math.max(0, this.foamTime - dt);
    if (this.frozen) { this.sailing = false; return; }
    if (this.extra === 'foam' && press && this.shots > 0 && this.foamTime <= 0) {
      this.shots--;
      this.foamTime = 0.95;
      this.events.push({ type: 'foam' });
    } else if (this.extra === 'sail') {
      const was = this.sailing;
      this.sailing = on && this.wind > (was ? 0 : 0.15);
      this.wind = clamp(this.wind + (this.sailing ? -dt / 2.6 : dt / 8), 0, 1);
      if (was !== this.sailing) this.events.push({ type: 'sail', on: this.sailing });
    }
  }
  refillExtra() { this.shots = FOAM_SHOTS; this.wind = 1; this.foamTime = 0; this.sailing = false; }

  /** Vier Strahlen nach unten, je eine Feder. Schreibt Impulse in vel/ang. */
  private suspension(dt: number) {
    const t = this.tune;
    const k = (this.mass * t.gravity) / (4 * t.springSag);
    const c = 2 * t.springDamp * Math.sqrt((k * this.mass) / 4);
    let n = 0;
    _d.copy(this.up).negate();
    const N = _t.set(0, 0, 0);
    for (const wh of this.wheels) {
      const arm = _r.copy(wh.mount).applyQuaternion(this.quat);
      _o.copy(this.pos).add(arm);
      const max = REST + WHEEL_R;
      const hit = this.world.castRayAndGetNormal(
        new RAPIER.Ray(_o, _d), max, true, undefined, GROUPS.wheelRay, undefined, this.body,
      );
      wh.spin += (this.speed / WHEEL_R) * dt * (this.frozen ? 0 : 1);
      if (!hit || hit.normal.y < 0.25) {
        wh.grounded = false;
        wh.compress = 0;
        wh.drop = lerp(wh.drop, REST, damp(18, dt));
        continue;
      }
      n++;
      N.x += hit.normal.x; N.y += hit.normal.y; N.z += hit.normal.z;
      const comp = max - hit.timeOfImpact;
      const rate = wh.grounded ? (comp - wh.compress) / dt : 0;
      wh.compress = comp;
      wh.grounded = true;
      wh.drop = hit.timeOfImpact - WHEEL_R;
      // progressive Feder: ab 24 cm deutlich härter, damit Landungen nicht durchschlagen
      const f = k * comp + k * 3 * Math.max(0, comp - 0.24) + c * clamp(rate, -6, 9);
      if (f <= 0) continue;
      const j = Math.min(f, this.mass * 60) * dt;
      // Impuls entlang der Fahrzeug-Hochachse/Boden gemischt
      _v.set(hit.normal.x, hit.normal.y, hit.normal.z).multiplyScalar(j);
      this.vel.addScaledVector(_v, 1 / this.mass);
      this.addTorqueImpulse(arm, _v);
    }
    if (n) this.normal.lerp(N.normalize(), damp(25, dt)).normalize();
    else this.normal.lerp(_t.set(0, 1, 0), damp(2, dt)).normalize();
    return n;
  }

  private addTorqueImpulse(arm: Vector3, impulse: Vector3) {
    // Drehimpuls in Fahrzeugkoordinaten mit diagonaler Trägheit
    const l = new Vector3().crossVectors(arm, impulse).applyQuaternion(_q.copy(this.quat).conjugate());
    const m = this.mass / BASE_MASS;
    l.set(l.x / (75 * m), 0, l.z / (42 * m)).applyQuaternion(this.quat);
    this.ang.add(l);
  }

  private drive(input: KartInput, dt: number) {
    const t = this.tune, v = this.vel, n = this.normal;
    const f = _o.copy(this.fwd).addScaledVector(n, -this.fwd.dot(n)).normalize();
    const left = _d.crossVectors(n, f);
    let vf = v.dot(f), vl = v.dot(left);
    const vn = v.dot(n);
    const rough = this.where.onRoad ? 0 : 1 - this.offroad;
    const patch = this.track.patchAt(this.where);
    this.onIce = patch === 'ice';
    const gripMul = (1 - 0.28 * rough) * (this.onIce ? 0.42 : 1) * (this.sailing ? 0.82 : 1) * this.track.gripScale;

    // --- Längs: Hang, Widerstand, Anschieben, Bremse, Boost
    const sp = Math.hypot(vf, vl);
    let a = 0;
    this.pushing = false;
    if (this.frozen) {
      v.addScaledVector(f, -vf).addScaledVector(left, -vl);
      vf = vl = 0;
    } else {
      if (f.y < 0) a += -f.y * t.gravity * t.slopeBoost * this.pace;
      a -= Math.sign(vf) * (0.25 + (t.drag / (this.pace * this.pace)) * (1 - 0.35 * this.draft) * vf * vf + (rough * 0.16 + (patch === 'sand' ? 0.3 : 0)) * Math.abs(vf));
      if (input.brake) {
        if (vf > 0.8) a -= t.brake * gripMul;
        else if (vf > -3.5) { a -= 7; this.pushing = true; }
      } else if (vf < 7) {
        a += 6.5 * (BASE_MASS / this.mass) * (1 - Math.max(0, vf) / 7);
        this.pushing = vf < 5;
      }
      if (vf > 6) a += 2.6 * this.draft;
      if (this.foamTime > 0) a += vf < 36 ? 7 : 0;
      if (this.sailing) a += vf < 33 ? 2.2 : 0;
      if (this.boostTime > 0) {
        this.boostTime -= dt;
        a += t.boost * (vf < 34 ? 1 : 0);
      }
    }
    let dvf = a * dt;

    // --- Drift starten / halten / beenden
    const wantDrift = input.drift && !this.frozen;
    if (!this.drifting && wantDrift && Math.abs(input.steer) > 0.25 && vf > 8 && this.stun <= 0) {
      this.drifting = -Math.sign(input.steer);
      this.driftTime = 0;
      v.addScaledVector(n, 1.6); // kleiner Hüpfer
      this.events.push({ type: 'driftStart' });
    }
    if (this.drifting && (!wantDrift || vf < 5.5 || this.stun > 0)) this.endDrift(!wantDrift);

    // --- Quer
    const steerL = -this.steer; // + = links
    let yawRate: number, yawResp = t.steerResponse;
    if (this.drifting) {
      // auf der Wiese lädt der Drift kaum
      this.driftTime += dt * (this.where.onRoad ? 1 : 0.25);
      const dir = this.drifting;
      const inward = clamp(steerL * dir, -1, 1);
      const turn = lerp(0.35, 1.45, (inward + 1) / 2) * dir;
      const omega = (turn * t.driftTurn * gripMul) / Math.max(sp, 9);
      const slipNow = Math.atan2(-vl, vf);                     // + = Nase links der Fahrtrichtung
      const slipWant = dir * ((t.driftAngle * Math.PI) / 180) * lerp(0.7, 1.25, (inward + 1) / 2);
      // Fahrtrichtung drehen, Tempo weitgehend erhalten
      const vx = f.x * vf + left.x * vl, vy = f.y * vf + left.y * vl, vz = f.z * vf + left.z * vl;
      const g = _v.set(vx, vy, vz);
      const side = _r.crossVectors(n, g).normalize();
      g.addScaledVector(side, omega * sp * dt).normalize().multiplyScalar(Math.max(0, sp + dvf - 0.9 * dt));
      v.copy(g).addScaledVector(n, vn);
      // weich in den Driftwinkel hineingleiten statt einzurasten
      yawRate = omega + clamp(wrapAngle(slipWant - slipNow) * 4.5, -1.5, 1.5);
      yawResp = 9;
    } else {
      const curv = Math.min(1 / 5, (t.steerG * gripMul) / Math.max(vf * vf, 1));
      yawRate = steerL * vf * curv;
      const want = -vl * damp(t.grip * gripMul * (this.stun > 0 ? 0.25 : 1), dt);
      const lim = t.steerG * 1.6 * gripMul * dt;
      const dvl = clamp(want, -lim, lim);
      // ein Teil der abgebauten Quergeschwindigkeit wird Vortrieb statt Reibung
      if (vf > 3) dvf += Math.abs(dvl) * Math.min(0.5, Math.abs(vl) / Math.max(vf, 1)) * 0.8;
      v.addScaledVector(f, dvf).addScaledVector(left, dvl);
    }
    vf = v.dot(f); vl = v.dot(left);
    this.speed = vf;
    this.slip = vl;

    // --- Gieren + Ausrichten am Boden
    const w = this.ang;
    const wy = w.dot(n);
    const resp = this.stun > 0 ? 2.5 : yawResp;
    const dw = (yawRate - wy) * damp(resp, dt);
    w.addScaledVector(n, dw);
    this.align(n, 28, 3.2, dt);
  }

  private endDrift(reward: boolean) {
    if (reward) {
      const lvl = this.driftTime > DRIFT_T[1] ? 2 : this.driftTime > DRIFT_T[0] ? 1 : 0;
      if (lvl) {
        this.boostTime = lvl === 2 ? 1.15 : 0.6;
        this.events.push({ type: 'boost', level: lvl });
      }
    }
    this.drifting = 0;
    this.driftTime = 0;
  }

  get driftLevel() {
    return !this.drifting ? 0 : this.driftTime > DRIFT_T[1] ? 2 : this.driftTime > DRIFT_T[0] ? 1 : 0;
  }

  /** Drehmoment, das die Hochachse sanft Richtung n zieht. */
  private align(n: Vector3, k: number, d: number, dt: number) {
    const w = this.ang;
    const ax = _r.crossVectors(this.up, n);
    w.addScaledVector(ax, k * dt);
    const yaw = w.dot(this.up);
    const f = damp(d, dt);
    // nur Roll/Nick dämpfen, Gieren nicht anfassen
    w.addScaledVector(this.up, -yaw).multiplyScalar(1 - f).addScaledVector(this.up, yaw);
  }

  private air(dt: number) {
    const v = this.vel;
    // Nase folgt leicht der Flugbahn, Kiste bleibt aufrecht
    const h = Math.hypot(v.x, v.z);
    const tilt = clamp(-v.y / Math.max(h, 6), -0.35, 0.45);
    const n = _v.set(0, 1, 0).addScaledVector(_o.set(this.fwd.x, 0, this.fwd.z).normalize(), tilt).normalize();
    this.align(n, 26, 2.6, dt);
    const w = this.ang, yaw = w.dot(this.up);
    w.addScaledVector(this.up, (-this.steer * 1.3 - yaw) * damp(4, dt));
    // etwas Luftlenkung, damit man Landungen korrigieren kann
    const left = _d.set(this.fwd.z, 0, -this.fwd.x).normalize();
    v.addScaledVector(left, -this.steer * 3.5 * dt);
    if (this.sailing) {
      // Segel im Sprung: gleiten
      if (v.y < 0) v.y += this.tune.gravity * 0.45 * dt;
      v.addScaledVector(this.fwd, 0.8 * dt);
    }
    if (this.foamTime > 0) v.addScaledVector(this.fwd, 5 * dt);
    this.speed = v.dot(this.fwd);
    this.slip = v.dot(left);
    if (this.airTime > 0.3 && this.drifting) this.endDrift(false);
  }

  /** Nach world.step(): Zustand lesen, Crashs erkennen, ggf. zurücksetzen. */
  postStep() {
    const ox = this.preVel.x, oy = this.preVel.y, oz = this.preVel.z;
    this.read();
    // Geschwindigkeitssprung durch Kontakte (Schwerkraft herausgerechnet)
    const dv = _v.set(this.vel.x - ox, this.vel.y - oy + this.tune.gravity * DT, this.vel.z - oz);
    const into = dv.dot(this.normal);
    const lateral = _r.copy(dv).addScaledVector(this.normal, -into);
    // Ein Aufprall verteilt sich auf mehrere Schritte: über 5 Schritte aufsummieren
    if (lateral.length() > 0.5 && !this.frozen) {
      if (!this.hitSteps) { this.hitSteps = 5; this.hitSum.set(0, 0, 0); }
      this.hitSum.add(lateral);
    }
    const hit = this.hitSteps && --this.hitSteps === 0 ? this.hitSum.length() : 0;
    if (hit > 1.8) {
      this.events.push({ type: 'crash', force: hit, dir: this.hitSum.clone().normalize() });
      if (hit > 4) { this.stun = Math.min(0.55, hit * 0.05); if (this.drifting) this.endDrift(false); }
    }
    this.accel.lerp(_o.subVectors(this.vel, this.lastVel).divideScalar(DT), 0.35);
    this.lastVel.copy(this.vel);

    this.where = this.track.locate(this.pos.x, this.pos.z, this.where.s);

    // Rettung: umgekippt, festgefahren oder weit draußen
    const flipped = this.up.y < 0.35;
    const lost = Math.abs(this.where.u) - this.where.hw > 27 || this.pos.y < this.track.heightAt(this.pos.x, this.pos.z) - 2;
    this.stuck = flipped ? this.stuck + DT : 0;
    if (this.stuck > 1.2 || lost) this.respawn();
  }
  private readonly lastVel = new Vector3();
}
