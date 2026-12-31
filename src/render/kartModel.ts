import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { Spring, clamp, damp, lerp } from '../core/math';
import { WHEEL_R, type Kart } from '../physics/kart';
import { GROUPS } from '../physics/world';
import { PLAYER_LOOK, type Look } from '../race/personas';
import { PAL, ball, box, cartoon, cyl, textTexture, type Piece } from './toon';

interface Loose {
  group: THREE.Group;
  home: THREE.Vector3;
  half: [number, number, number];
  sx: Spring; sz: Spring;
  body: RAPIER.RigidBody | null;
  age: number;
}

const capsule = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);

/** Die Standard-Holzkiste mit Fahrer. Alles, was lose ist, wackelt und kann abfallen. */
export class KartModel {
  readonly root = new THREE.Group();
  private chassis = new THREE.Group();
  private driver = new THREE.Group();
  private head = new THREE.Group();
  private scarf: THREE.Mesh[] = [];
  private shoes: THREE.Group[] = [];
  private wheels: { steer: THREE.Group; spin: THREE.Object3D }[] = [];
  private bar = new THREE.Group();
  private sail = new THREE.Group();
  private cloth = new THREE.Group();
  private can: THREE.Object3D | null = null;
  private hoist = 0;
  private loose: Loose[] = [];

  private roll = new Spring(2.6, 0.2);
  private pitch = new Spring(2.9, 0.22);
  private squash = new Spring(4.2, 0.2);
  private headX = new Spring(2.2, 0.22);
  private headZ = new Spring(2.4, 0.22);
  private lean = 0;
  private time = 0;

  /** simple = Gegner: weniger Einzelteile, damit sechs Kisten flüssig bleiben */
  constructor(private scene: THREE.Scene, private kart: Kart, private world: RAPIER.World, private look: Look = PLAYER_LOOK, private simple = false) {
    this.chassis.add(cartoon(framePieces(look)));
    this.buildDriver();
    this.buildWheels();
    this.buildExtra();
    this.buildLoose();
    this.root.add(this.chassis);
    scene.add(this.root);
    if (!simple) this.root.traverse((o) => { o.frustumCulled = false; });
  }

  private buildDriver() {
    const d = this.driver, L = this.look, h = this.head;
    d.position.set(0, L.frame === 'sofa' ? 0.2 : 0.1, -0.42);
    d.add(cartoon([
      { g: capsule(0.23, 0.26), c: L.suit, p: [0, 0.3, 0] },
      { g: cyl(0.2, 0.22, 0.1, 12), c: L.main, p: [0, 0.57, 0] },
      { g: capsule(0.08, 0.34), c: L.suit, p: [0.25, 0.36, 0.26], r: [1.25, 0, 0.12] },
      { g: capsule(0.08, 0.34), c: L.suit, p: [-0.25, 0.36, 0.26], r: [1.25, 0, -0.12] },
      { g: ball(0.1, 8, 6), c: PAL.cream, p: [0.21, 0.3, 0.52] },
      { g: ball(0.1, 8, 6), c: PAL.cream, p: [-0.21, 0.3, 0.52] },
    ]));
    h.position.set(0, 0.68, 0.02);
    h.add(cartoon(headPieces(L)));
    d.add(h);
    this.chassis.add(d);
    // Lenkseil-Querholz
    this.bar.position.set(0, 0.4, 0.14);
    if (this.simple) return;
    // Schal flattert hinterher
    for (let i = 0; i < 4; i++) {
      const s = cartoon([{ g: box(0.15 - i * 0.012, 0.045, 0.2), c: i % 2 ? PAL.cream : PAL.orange, p: [0, 0, -0.1] }]);
      if (i) { s.position.z = -0.19; this.scarf[i - 1].add(s); } else { s.position.set(0.08, 0.6, -0.2); d.add(s); }
      this.scarf.push(s);
    }
    this.bar.add(cartoon(steerPieces(L.steer)));
    this.chassis.add(this.bar);
    // Füße zum Anschieben
    for (const x of [0.6, -0.6]) {
      const g = new THREE.Group();
      g.position.set(x, 0.05, -0.1);
      g.add(cartoon([
        { g: capsule(0.075, 0.36), c: PAL.dark, p: [0, -0.24, 0] },
        { g: capsule(0.1, 0.16), c: PAL.red, p: [0, -0.5, 0.07], r: [Math.PI / 2, 0, 0] },
      ]));
      this.shoes.push(g);
      this.chassis.add(g);
    }
  }

  private buildWheels() {
    this.kart.wheels.forEach((w, i) => {
      const steer = new THREE.Group();
      const m = cartoon(wheelPieces(this.look.wheels, i, Math.sign(w.mount.x)));
      // leicht krumm montiert
      const spin = new THREE.Group();
      m.rotation.z = [0.05, -0.08, 0.03, 0.09][i] * (this.look.wheels === 'race' ? 0.4 : 1);
      spin.add(m); steer.add(spin);
      steer.position.copy(w.mount);
      this.root.add(steer);
      this.wheels.push({ steer, spin });
    });
  }

  private buildExtra() {
    const k = this.look.extra;
    if (k === 'sail') {
      const g = this.sail;
      g.position.set(0, 0.2, -0.98);
      g.add(cartoon([{ g: cyl(0.035, 0.045, 2.1, 7), c: PAL.woodDark, p: [0, 1.0, 0] }]));
      const cloth: Piece[] = [];
      // gewölbtes Streifensegel
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.27, bow = 0.34 * (1 - ((i - 2.5) / 3) ** 2);
        cloth.push({ g: box(0.28, 1.15, 0.03), c: i % 2 ? PAL.cream : PAL.orange, p: [x, 0, bow], r: [0, -(i - 2.5) * 0.2, 0] });
      }
      cloth.push({ g: cyl(0.03, 0.03, 1.8, 6), c: PAL.woodLight, p: [0, 0.62, 0], r: [0, 0, Math.PI / 2] });
      this.cloth.add(cartoon(cloth));
      this.cloth.position.y = 1.35;
      g.add(this.cloth);
      this.chassis.add(g);
    } else if (k === 'foam') {
      const sofa = this.look.frame === 'sofa';
      const g = cartoon([
        { g: cyl(0.14, 0.14, 0.52, 14), c: PAL.red, r: [Math.PI / 2, 0, 0] }, { g: ball(0.14, 12, 8), c: PAL.red, p: [0, 0, 0.26] },
        { g: cyl(0.06, 0.06, 0.12, 8), c: PAL.dark, p: [0, 0, -0.31], r: [Math.PI / 2, 0, 0] }, { g: new THREE.ConeGeometry(0.11, 0.22, 10), c: PAL.dark, p: [0, 0, -0.44], r: [Math.PI / 2, 0, 0] },
        { g: box(0.2, 0.02, 0.16), c: PAL.white, p: [0, 0.14, 0.05], flat: true },
      ]);
      g.position.set(sofa ? 0.36 : 0.2, sofa ? 0.92 : 0.62, sofa ? -0.85 : -0.92);
      this.chassis.add(g);
      this.can = g;
    }
  }

  private buildLoose() {
    const add = (pos: [number, number, number], half: [number, number, number], pcs: Piece[], freq: number, extra?: THREE.Object3D) => {
      const group = new THREE.Group();
      group.add(cartoon(pcs));
      if (extra) group.add(extra);
      group.position.set(...pos);
      this.chassis.add(group);
      this.loose.push({ group, home: new THREE.Vector3(...pos), half, sx: new Spring(freq, 0.1), sz: new Spring(freq * 1.15, 0.1), body: null, age: 0 });
    };
    // Startnummer vorn
    const num = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ map: textTexture(this.look.number, { w: 128, h: 128, bg: '#fff1d6', fg: '#2b1d1a', size: this.look.number.length > 1 ? 78 : 100 }) }));
    num.position.z = 0.045;
    add([0, 0.1, this.look.frame === 'wanne' ? 1.3 : this.look.frame === 'sofa' ? 1.13 : 1.16], [0.2, 0.2, 0.04], [{ g: cyl(0.23, 0.23, 0.07, 20), c: this.look.main, r: [Math.PI / 2, 0, 0] }], 5.5, num);
    // Fahne an langer Stange
    add([-0.42, 0.2, -0.95], [0.05, 0.6, 0.2], [
      { g: cyl(0.022, 0.03, 1.5, 6), c: PAL.woodLight, p: [0, 0.75, 0] },
      { g: box(0.03, 0.32, 0.5), c: this.look.main, p: [0, 1.32, -0.26] },
      { g: ball(0.06, 8, 6), c: PAL.yellow, p: [0, 1.52, 0] },
    ], 1.7);
    if (this.simple) return;
    // Kochtopf als Auspuff
    add([0.34, 0.1, -1.12], [0.16, 0.12, 0.16], [
      { g: cyl(0.17, 0.15, 0.24, 14), c: PAL.metal, r: [-1.2, 0, 0] },
      { g: cyl(0.14, 0.14, 0.02, 14), c: PAL.dark, p: [0, 0.045, -0.115], r: [-1.2, 0, 0], flat: true },
      { g: box(0.05, 0.05, 0.26), c: PAL.dark, p: [0.18, 0.05, 0.05], flat: true },
    ], 4.2);
    // Laterne
    add([0.44, 0.38, 0.62], [0.1, 0.14, 0.1], [
      { g: cyl(0.09, 0.1, 0.18, 8), c: PAL.yellow },
      { g: new THREE.ConeGeometry(0.13, 0.12, 8), c: PAL.teal, p: [0, 0.15, 0] },
      { g: cyl(0.12, 0.12, 0.04, 8), c: PAL.teal, p: [0, -0.1, 0] },
    ], 3.6);
    // Ersatzrad hinten
    add([-0.12, 0.28, -1.12], [0.24, 0.24, 0.06], [
      { g: cyl(0.25, 0.25, 0.11, 16), c: PAL.dark, r: [Math.PI / 2 - 0.1, 0, 0] },
      { g: cyl(0.15, 0.15, 0.13, 12), c: PAL.teal, r: [Math.PI / 2 - 0.1, 0, 0], flat: true },
    ], 4.8);
    // lose Seitenplanke
    add([-0.58, 0.05, 0.05], [0.04, 0.12, 0.6], [
      { g: box(0.06, 0.22, 1.2), c: PAL.teal, r: [0.05, 0, 0] },
      { g: ball(0.035, 6, 5), c: PAL.metal, p: [-0.04, 0, 0.5], flat: true },
    ], 6);
  }

  dispose() {
    this.root.removeFromParent();
    disposeTree(this.root);
  }

  get partsLeft() { return this.loose.filter((l) => !l.body && l.group.visible).length; }
  get partsTotal() { return this.loose.length; }

  /** Ein Teil fliegt ab. */
  dropPart(dir: THREE.Vector3) {
    const left = this.loose.filter((l) => !l.body && l.group.visible);
    if (!left.length) return false;
    const l = left[Math.floor(Math.random() * left.length)];
    const p = l.group.getWorldPosition(new THREE.Vector3()), q = l.group.getWorldQuaternion(new THREE.Quaternion());
    this.scene.attach(l.group);
    l.group.scale.setScalar(1);
    const v = this.kart.vel, r = () => Math.random() - 0.5;
    l.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + 0.2, p.z).setRotation(q)
      .setLinvel(v.x * 0.75 + dir.x * 3 + r() * 4, Math.max(v.y, -2) + 6 + Math.random() * 3, v.z * 0.75 + dir.z * 3 + r() * 4)
      .setAngvel({ x: r() * 22, y: r() * 22, z: r() * 22 }).setAngularDamping(0.6));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(...l.half).setDensity(40).setRestitution(0.55).setFriction(0.6).setCollisionGroups(GROUPS.debris), l.body);
    l.age = 0;
    return true;
  }

  /** Kiste wieder zusammenbauen. */
  repair() {
    for (const l of this.loose) {
      if (l.body) { this.world.removeRigidBody(l.body); l.body = null; }
      this.chassis.add(l.group);
      l.group.position.copy(l.home); l.group.quaternion.identity(); l.group.scale.setScalar(1); l.group.visible = true;
      l.sx.reset(); l.sz.reset();
    }
    for (const s of [this.roll, this.pitch, this.squash, this.headX, this.headZ]) s.reset();
  }

  /** Stoß in die Wackelfedern. */
  jolt(f: number) {
    const k = clamp(f / 8, 0, 1.6);
    this.squash.kick(-5 * k);
    this.roll.kick((Math.random() - 0.5) * 6 * k);
    this.pitch.kick(2.6 * k);
    this.headX.kick(7 * k);
    for (const l of this.loose) { l.sx.kick((Math.random() - 0.5) * 14 * k); l.sz.kick((Math.random() - 0.5) * 14 * k); }
  }

  update(alpha: number, dt: number) {
    const k = this.kart, w = k.tune.wobble;
    this.time += dt;
    this.root.position.lerpVectors(k.prevPos, k.pos, alpha);
    this.root.quaternion.slerpQuaternions(k.prevQuat, k.quat, alpha);

    // Beschleunigung in Fahrzeugkoordinaten treibt das Wackeln
    const a = _a.copy(k.accel).applyQuaternion(_q.copy(k.quat).conjugate());
    const side = clamp(a.x, -30, 30), lon = clamp(a.z, -30, 30), ver = clamp(a.y, -40, 40);
    const rattle = k.grounded ? clamp(k.speed / 25, 0, 1.3) * (k.where.onRoad ? 1 : 2.4) : 0;
    const t = this.time;
    const buzz = (f: number, o: number) => Math.sin(t * f + o) * Math.sin(t * f * 0.37 + o * 2) * rattle;
    const steps = Math.max(1, Math.ceil(dt / 0.009)), h = Math.min(dt, 0.05) / steps;
    for (let i = 0; i < steps; i++) {
      this.roll.step(side * 0.0085 * w, h);
      this.pitch.step(-lon * 0.005 * w, h);
      this.squash.step(clamp(ver * 0.0035, -0.16, 0.16) * w, h);
      this.headX.step(-lon * 0.014 * w, h);
      this.headZ.step(side * 0.012 * w, h);
      for (const l of this.loose) if (!l.body) {
        l.sx.step((-lon * 0.012 + buzz(41, l.home.x * 9) * 0.05) * w, h);
        l.sz.step((side * 0.014 + buzz(37, l.home.z * 7) * 0.05) * w, h);
      }
    }
    const c = this.chassis, sq = clamp(this.squash.x, -0.28, 0.28);
    c.rotation.set(clamp(this.pitch.x, -0.35, 0.35) + buzz(47, 0) * 0.008 * w, 0, clamp(this.roll.x, -0.4, 0.4) + buzz(39, 1) * 0.01 * w);
    c.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    c.position.y = buzz(53, 2) * 0.012 * w;

    this.lean = lerp(this.lean, k.steer * 0.32 + (k.drifting ? -k.drifting * 0.28 : 0), damp(8, dt));
    this.driver.rotation.set(k.boostTime > 0 || k.foamTime > 0 ? -0.2 : 0.04, 0, this.lean);
    this.head.rotation.set(clamp(this.headX.x, -0.6, 0.6), clamp(-k.steer * 0.5, -0.6, 0.6), clamp(this.headZ.x, -0.5, 0.5) - this.lean * 0.5);
    this.bar.rotation.y = -k.steer * 0.55;

    this.root.visible = !(k.ghost > 0 && Math.floor(k.ghost * 10) % 2);
    this.hoist = lerp(this.hoist, k.sailing ? 1 : 0, damp(9, dt));
    if (this.look.extra === 'sail') {
      // eingerollt nur ein schmales Tuch oben am Mast
      this.cloth.scale.set(0.35 + this.hoist * 0.65, 0.14 + this.hoist * 0.86, 0.25 + this.hoist * (0.85 + Math.sin(t * 13) * 0.1));
      this.cloth.position.y = 1.9 - this.hoist * 0.55;
    }
    if (this.can) { const z = k.foamTime > 0 ? 1 + Math.sin(t * 70) * 0.06 : 1; this.can.scale.set(z, z, 1); }
    const push = k.pushing && !k.frozen;
    this.shoes.forEach((s, i) => {
      s.visible = push;
      s.rotation.x = Math.sin(t * 15 + i * Math.PI) * 0.8;
    });
    const wind = clamp(k.speed / 18, 0.15, 1.2);
    this.scarf.forEach((s, i) => {
      s.rotation.x = (i ? 0 : lerp(-1.3, -0.1, Math.min(1, wind))) + Math.sin(t * (8 + wind * 9) - i * 1.1) * 0.22 * wind;
      s.rotation.y = Math.sin(t * 7 - i * 0.9) * 0.18 * wind + (i ? 0 : this.lean * 0.6);
    });

    this.wheels.forEach((m, i) => {
      const wh = k.wheels[i];
      m.steer.position.set(wh.mount.x, wh.mount.y - wh.drop, wh.mount.z);
      m.steer.rotation.y = wh.front ? -k.steer * 0.45 + k.drifting * -0.25 : 0;
      m.spin.rotation.x = wh.spin;
    });

    for (const l of this.loose) {
      if (l.body) {
        const p = l.body.translation(), r = l.body.rotation();
        l.group.position.set(p.x, p.y, p.z);
        l.group.quaternion.set(r.x, r.y, r.z, r.w);
        l.age += dt;
        if (l.age > 7) l.group.scale.setScalar(Math.max(0.001, 1 - (l.age - 7) * 2));
        if (l.age > 7.5) { this.world.removeRigidBody(l.body); l.body = null; l.group.visible = false; }
      } else {
        l.group.rotation.set(clamp(l.sx.x, -0.7, 0.7), 0, clamp(l.sz.x, -0.7, 0.7));
      }
    }
  }
}
type V3 = [number, number, number];

function wheelPieces(kind: Look['wheels'], i: number, side: number): Piece[] {
  const z = Math.PI / 2, R = WHEEL_R, o = side * 0.075;
  const disc = (r: number, w: number, c: number, flat = true): Piece => ({ g: cyl(r, r, w, 18), c, r: [0, 0, z], flat });
  const P: Piece[] = [];
  if (kind === 'wood') {
    P.push(disc(R, 0.16, PAL.metal, false), disc(R * 0.9, 0.175, PAL.wood), disc(0.1, 0.24, PAL.woodDark));
    for (let k = 0; k < 2; k++) P.push({ g: box(0.012, R * 1.7, 0.035), c: PAL.woodDark, p: [side * 0.089, 0, (k - 0.5) * 0.2], flat: true });
    for (let k = 0; k < 4; k++) P.push({ g: ball(0.028, 6, 4), c: PAL.dark, p: [side * 0.09, Math.sin(k * z + 0.8) * 0.21, Math.cos(k * z + 0.8) * 0.21], flat: true });
  } else if (kind === 'fat') {
    P.push(disc(R, 0.27, 0x33292b, false), disc(R * 0.56, 0.285, PAL.red), disc(0.08, 0.33, PAL.metal));
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; P.push({ g: box(0.285, 0.07, 0.1), c: 0x4a3d3f, p: [0, Math.sin(a) * R * 0.97, Math.cos(a) * R * 0.97], r: [-a + z, 0, 0], flat: true }); }
    for (let k = 0; k < 3; k++) P.push({ g: ball(0.03, 6, 4), c: PAL.cream, p: [side * 0.145, Math.sin(k * 2.09) * 0.13, Math.cos(k * 2.09) * 0.13], flat: true });
  } else if (kind === 'race') {
    P.push({ g: new THREE.TorusGeometry(R - 0.03, 0.035, 8, 26), c: PAL.dark, r: [0, z, 0] });
    P.push({ g: new THREE.TorusGeometry(R - 0.075, 0.02, 6, 26), c: PAL.teal, r: [0, z, 0], flat: true });
    P.push({ g: cyl(0.05, 0.05, 0.2, 8), c: PAL.orange, r: [0, 0, z] });
    for (let k = 0; k < 6; k++) P.push({ g: box(0.012, (R - 0.05) * 2, 0.012), c: PAL.metal, r: [(k * Math.PI) / 6, 0, 0], flat: true });
  } else {
    P.push(disc(R, 0.13, PAL.dark, false), disc(R * 0.76, 0.145, i % 3 === 0 ? PAL.cream : PAL.yellow), { g: cyl(0.09, 0.09, 0.22, 10), c: PAL.orange, r: [0, 0, z], flat: true });
    for (let k = 0; k < 3; k++) P.push({ g: box(0.02, R * 1.44, 0.07), c: PAL.woodDark, p: [o, 0, 0], r: [(k * Math.PI) / 3, 0, 0], flat: true });
  }
  return P;
}

function steerPieces(kind: Look['steer']): Piece[] {
  if (kind === 'bike') return [
    { g: cyl(0.03, 0.03, 0.6, 8), c: PAL.metal, r: [0, 0, Math.PI / 2] }, { g: cyl(0.035, 0.035, 0.5, 8), c: PAL.teal, p: [0, -0.2, 0.14], r: [0.6, 0, 0] },
    { g: cyl(0.05, 0.05, 0.15, 8), c: PAL.dark, p: [0.3, 0, -0.02], r: [0, 0, Math.PI / 2] }, { g: cyl(0.05, 0.05, 0.15, 8), c: PAL.dark, p: [-0.3, 0, -0.02], r: [0, 0, Math.PI / 2] },
    { g: ball(0.065, 8, 6), c: PAL.yellow, p: [0.14, 0.07, 0] },
  ];
  if (kind === 'kart') return [
    { g: new THREE.TorusGeometry(0.21, 0.04, 8, 20), c: PAL.dark, r: [-0.5, 0, 0] }, { g: box(0.38, 0.05, 0.04), c: PAL.orange, r: [-0.5, 0, 0], flat: true },
    { g: ball(0.06, 8, 6), c: PAL.orange }, { g: cyl(0.035, 0.035, 0.5, 8), c: PAL.metal, p: [0, -0.14, 0.2], r: [1.0, 0, 0] },
  ];
  return [
    { g: cyl(0.04, 0.04, 0.62, 8), c: PAL.woodLight, r: [0, 0, Math.PI / 2] },
    { g: cyl(0.018, 0.018, 0.62, 5), c: PAL.cream, p: [0.26, -0.16, 0.26], r: [1.05, 0, 0] },
    { g: cyl(0.018, 0.018, 0.62, 5), c: PAL.cream, p: [-0.26, -0.16, 0.26], r: [1.05, 0, 0] },
  ];
}

function framePieces(L: Look): Piece[] {
  const P: Piece[] = [];
  const axle = (z: number): Piece => ({ g: cyl(0.045, 0.045, 1.3, 7), c: PAL.dark, p: [0, -0.26, z], r: [0, 0, Math.PI / 2], flat: true });
  P.push(axle(-0.78), axle(0.78));
  if (L.frame === 'wanne') {
    // Badewanne mit Schaum, Wulstrand und Wasserhahn
    P.push({ g: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c: L.main, p: [0, 0.32, 0], s: [0.56, 0.56, 1.16] });
    P.push({ g: new THREE.TorusGeometry(1, 0.065, 8, 26), c: L.main, p: [0, 0.32, 0], r: [Math.PI / 2, 0, 0], s: [0.57, 1.17, 1] });
    P.push({ g: new THREE.CylinderGeometry(1, 1, 0.02, 22), c: 0xbfe9fb, p: [0, 0.29, 0], s: [0.54, 1, 1.13], flat: true });
    const foam: V3[] = [[0.3, 0.33, 0.5], [-0.28, 0.33, 0.62], [0.05, 0.35, 0.78], [-0.36, 0.33, 0.1], [0.36, 0.33, -0.05], [0.25, 0.33, -0.72], [-0.2, 0.34, -0.85]];
    foam.forEach((p, i) => P.push({ g: ball(0.13 + (i % 3) * 0.035, 8, 6), c: PAL.white, p }));
    P.push({ g: cyl(0.045, 0.045, 0.4, 8), c: PAL.metal, p: [0, 0.5, 1.08] }, { g: cyl(0.045, 0.045, 0.26, 8), c: PAL.metal, p: [0, 0.68, 0.97], r: [Math.PI / 2, 0, 0] });
    for (const x of [-0.13, 0.13]) P.push({ g: ball(0.07, 8, 6), c: L.accent, p: [x, 0.46, 1.1] });
    P.push({ g: new THREE.TorusGeometry(0.985, 0.03, 6, 26), c: L.accent, p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0], s: [0.55, 1.13, 1], flat: true });
    return P;
  }
  if (L.frame === 'sofa') {
    P.push({ g: box(1.06, 0.26, 1.5), c: L.main, p: [0, -0.06, -0.1] });
    P.push({ g: box(1.06, 0.72, 0.26), c: L.main, p: [0, 0.4, -0.86], r: [-0.14, 0, 0] });
    for (const x of [-0.5, 0.5]) {
      P.push({ g: box(0.2, 0.34, 1.25), c: L.main, p: [x, 0.16, -0.2] });
      P.push({ g: cyl(0.14, 0.14, 1.3, 12), c: L.main, p: [x, 0.36, -0.2], r: [Math.PI / 2, 0, 0] });
      P.push({ g: cyl(0.09, 0.09, 1.32, 10), c: L.accent, p: [x, 0.36, -0.2], r: [Math.PI / 2, 0, 0], flat: true });
    }
    P.push({ g: box(0.74, 0.16, 0.95), c: L.accent, p: [0, 0.14, -0.25] });
    P.push({ g: box(0.34, 0.32, 0.12), c: L.accent, p: [0.26, 0.5, -0.66], r: [-0.3, 0, 0.35] });
    for (const x of [-0.26, 0.26]) for (const y of [0.3, 0.56]) P.push({ g: ball(0.035, 6, 5), c: L.accent, p: [x, y, -0.985 + (y - 0.4) * -0.14], flat: true });
    // Brett mit Achse davor
    P.push({ g: box(0.5, 0.08, 1.1), c: PAL.wood, p: [0, -0.18, 0.7] });
    P.push({ g: box(0.86, 0.3, 0.12), c: PAL.woodLight, p: [0, 0.02, 1.02] });
    return P;
  }
  // Holzkiste
  P.push({ g: box(0.98, 0.1, 2.1), c: PAL.woodDark, p: [0, -0.2, 0] });
  const plank = (side: number, y: number, c: number, rz: number, len: number) =>
    P.push({ g: box(0.08, 0.2, len), c, p: [side * 0.49, y, -0.08], r: [rz, 0, side * -0.06] });
  plank(1, -0.05, PAL.wood, 0.02, 1.86); plank(1, 0.16, PAL.woodLight, -0.03, 1.8);
  plank(-1, -0.05, PAL.woodLight, -0.02, 1.84); plank(-1, 0.16, PAL.wood, 0.035, 1.88);
  P.push({ g: box(1.0, 0.42, 0.08), c: PAL.wood, p: [0, 0.06, -1.0], r: [-0.1, 0, 0.02] });
  P.push({ g: box(0.92, 0.3, 0.5), c: L.main, p: [0, 0.02, 0.86], r: [0.16, 0, 0] });
  P.push({ g: box(0.24, 0.31, 0.52), c: L.accent, p: [0, 0.03, 0.86], r: [0.16, 0, 0], flat: true });
  P.push({ g: box(1.0, 0.36, 0.08), c: PAL.woodDark, p: [0, 0.09, 0.58], r: [0.1, 0, 0] });
  P.push({ g: box(0.72, 0.5, 0.07), c: PAL.red, p: [0, 0.42, -0.72], r: [-0.18, 0, 0] });
  P.push({ g: box(0.62, 0.1, 0.5), c: PAL.red, p: [0, 0.0, -0.45] });
  for (const x of [-0.545, 0.545]) for (const z of [-0.85, 0.72]) P.push({ g: ball(0.035, 6, 5), c: PAL.metal, p: [x, 0.16, z], flat: true });
  return P;
}

function headPieces(L: Look): Piece[] {
  const k = L.head;
  const P: Piece[] = [
    { g: ball(0.27, 16, 12), c: PAL.skin, p: [0, 0.2, 0] },
    { g: ball(k === 'professor' ? 0.095 : 0.075, 10, 8), c: 0xff9e7a, p: [0, 0.16, 0.28] },
  ];
  const eyes = (rim: number | null, sleepy = false) => {
    for (const x of [0.11, -0.11]) {
      if (rim !== null) P.push({ g: cyl(0.105, 0.105, 0.08, 14), c: rim, p: [x, 0.26, 0.23], r: [Math.PI / 2, 0, Math.sign(x) * 0.15] });
      P.push({ g: ball(0.085, 10, 8), c: PAL.white, p: [x, 0.26, 0.255], s: [1, 1, 0.5], flat: rim !== null });
      P.push({ g: ball(0.036, 8, 6), c: PAL.dark, p: [x * 0.9, 0.25, 0.295], s: [1, 1, 0.4], flat: true });
      if (sleepy) P.push({ g: ball(0.092, 10, 8), c: 0xf2b083, p: [x, 0.3, 0.252], s: [1, 0.72, 0.56], flat: true });
    }
  };
  const cap = (c: number): Piece => ({ g: new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), c, p: [0, 0.23, -0.02], r: [-0.18, 0, 0] });
  const ears = (c: number) => { for (const x of [0.27, -0.27]) P.push({ g: ball(0.09, 8, 6), c, p: [x, 0.14, -0.02] }); };
  const grin = () => P.push({ g: box(0.17, 0.05, 0.03), c: PAL.white, p: [0, 0.055, 0.235], r: [0.4, 0, 0], flat: true });
  if (k === 'helm') { eyes(PAL.dark); P.push(cap(L.main)); ears(L.main); grin(); }
  else if (k === 'dutt') {
    eyes(PAL.yellow);
    P.push(cap(0xd9dde3), { g: ball(0.16, 10, 8), c: 0xeef1f4, p: [0, 0.6, -0.1] }, { g: ball(0.1, 8, 6), c: 0xd9dde3, p: [0.26, 0.2, -0.05] }, { g: ball(0.1, 8, 6), c: 0xd9dde3, p: [-0.26, 0.2, -0.05] });
    P.push({ g: box(0.12, 0.035, 0.03), c: PAL.red, p: [0, 0.06, 0.24], r: [0.4, 0, 0], flat: true });
  } else if (k === 'hoerner') {
    eyes(null);
    P.push(cap(L.accent)); ears(L.accent); grin();
    for (const x of [1, -1]) {
      P.push({ g: new THREE.ConeGeometry(0.08, 0.3, 8), c: PAL.cream, p: [x * 0.31, 0.46, -0.02], r: [0, 0, -x * 0.6] });
      P.push({ g: box(0.15, 0.045, 0.05), c: PAL.dark, p: [x * 0.11, 0.36, 0.26], r: [0, 0, x * 0.4], flat: true });
    }
  } else if (k === 'professor') {
    eyes(PAL.teal);
    for (const x of [1, -1]) for (const [dx, y, z, r] of [[0.27, 0.24, -0.06, 0.13], [0.33, 0.38, -0.08, 0.1], [0.3, 0.12, -0.08, 0.09]]) P.push({ g: ball(r, 8, 6), c: PAL.white, p: [x * dx, y, z] });
    P.push({ g: capsule(0.045, 0.16), c: PAL.white, p: [0, 0.09, 0.27], r: [0, 0, Math.PI / 2] });
  } else if (k === 'zoepfe') {
    eyes(null);
    P.push(cap(0x6b3fa8)); grin();
    for (const x of [1, -1]) P.push({ g: ball(0.13, 8, 6), c: 0x6b3fa8, p: [x * 0.36, 0.34, -0.08] }, { g: ball(0.1, 8, 6), c: 0x6b3fa8, p: [x * 0.48, 0.24, -0.14] }, { g: ball(0.05, 6, 5), c: L.main, p: [x * 0.28, 0.35, -0.06] });
  } else {
    eyes(null, true);
    P.push({ g: new THREE.TorusGeometry(0.27, 0.06, 8, 18), c: PAL.white, p: [0, 0.32, -0.02], r: [Math.PI / 2 - 0.15, 0, 0] });
    P.push({ g: new THREE.ConeGeometry(0.27, 0.5, 14), c: L.main, p: [0, 0.56, -0.07], r: [-0.25, 0, 0] });
    P.push({ g: new THREE.ConeGeometry(0.13, 0.34, 10), c: L.main, p: [0.1, 0.78, -0.2], r: [-1.3, 0, -0.6] }, { g: ball(0.09, 8, 6), c: PAL.white, p: [0.2, 0.8, -0.38] });
  }
  return P;
}
const _a = new THREE.Vector3(), _q = new THREE.Quaternion();

export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose?.();
    const mt = m.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
    if (mt && !Array.isArray(mt) && mt.map) { mt.map.dispose(); mt.dispose(); }
  });
}

/** Durchscheinende Kiste für den Geist im Zeitfahren. */
export function ghostModel(look: Look) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xcff1ff, transparent: true, opacity: 0.42, depthWrite: false });
  const g = new THREE.Group();
  const add = (p: Piece[], x: number, y: number, z: number) => {
    const m = cartoon(p, false);
    (m as THREE.Mesh).material = mat;
    m.traverse((o) => { if (o !== m) (o as THREE.Mesh).material = lineMat; });
    m.position.set(x, y, z); g.add(m);
  };
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x2f8fe0, transparent: true, opacity: 0.25, side: THREE.BackSide, depthWrite: false });
  add(framePieces(look), 0, 0, 0);
  add([{ g: capsule(0.23, 0.26), c: 0xffffff, p: [0, 0.3, 0] }], 0, 0.1, -0.42);
  add(headPieces(look), 0, 0.78, -0.4);
  for (const [i, x, z] of [[0, 0.62, 0.78], [1, -0.62, 0.78], [2, 0.62, -0.78], [3, -0.62, -0.78]]) add(wheelPieces(look.wheels, i, Math.sign(x)), x, -0.24, z);
  return g;
}

/** Unbewegte Kiste für die Werkstatt: nur die Felder, die das Modell liest. */
export function showcaseKart(): Kart {
  const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
  const w = (x: number, z: number) => ({ mount: new THREE.Vector3(x, 0.02, z), front: z > 0, grounded: true, compress: 0.1, drop: 0.26, spin: 0 });
  return {
    pos: v(), prevPos: v(), quat: q(), prevQuat: q(), vel: v(), accel: v(), fwd: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0),
    wheels: [w(0.62, 0.78), w(-0.62, 0.78), w(0.62, -0.78), w(-0.62, -0.78)],
    steer: 0, speed: 0, grounded: true, drifting: 0, boostTime: 0, foamTime: 0, sailing: false, pushing: false, frozen: true, ghost: 0,
    where: { onRoad: true }, tune: { wobble: 1 },
  } as unknown as Kart;
}
