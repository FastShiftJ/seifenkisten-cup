import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { Spring, clamp, damp, lerp } from '../core/math';
import { WHEEL_R, type Kart } from '../physics/kart';
import { GROUPS } from '../physics/world';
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
  private loose: Loose[] = [];

  private roll = new Spring(2.6, 0.2);
  private pitch = new Spring(2.9, 0.22);
  private squash = new Spring(4.2, 0.2);
  private headX = new Spring(2.2, 0.22);
  private headZ = new Spring(2.4, 0.22);
  private lean = 0;
  private time = 0;

  constructor(private scene: THREE.Scene, private kart: Kart, private world: RAPIER.World) {
    this.buildBody();
    this.buildDriver();
    this.buildWheels();
    this.buildLoose();
    this.root.add(this.chassis);
    scene.add(this.root);
    this.root.traverse((o) => { o.frustumCulled = false; });
  }

  private buildBody() {
    const P: Piece[] = [];
    // Boden + schiefe Planken
    P.push({ g: box(0.98, 0.1, 2.1), c: PAL.woodDark, p: [0, -0.2, 0] });
    const plank = (side: number, y: number, c: number, rz: number, len: number) =>
      P.push({ g: box(0.08, 0.2, len), c, p: [side * 0.49, y, -0.08], r: [rz, 0, side * -0.06] });
    plank(1, -0.05, PAL.wood, 0.02, 1.86); plank(1, 0.16, PAL.woodLight, -0.03, 1.8);
    plank(-1, -0.05, PAL.woodLight, -0.02, 1.84); plank(-1, 0.16, PAL.wood, 0.035, 1.88);
    P.push({ g: box(1.0, 0.42, 0.08), c: PAL.wood, p: [0, 0.06, -1.0], r: [-0.1, 0, 0.02] });
    // Schnauze mit orangefarbener Haube
    P.push({ g: box(0.92, 0.3, 0.5), c: PAL.orange, p: [0, 0.02, 0.86], r: [0.16, 0, 0] });
    P.push({ g: box(0.24, 0.31, 0.52), c: PAL.cream, p: [0, 0.03, 0.86], r: [0.16, 0, 0], flat: true });
    P.push({ g: box(1.0, 0.36, 0.08), c: PAL.woodDark, p: [0, 0.09, 0.58], r: [0.1, 0, 0] });
    // Rückenlehne: alte Stuhllehne
    P.push({ g: box(0.72, 0.5, 0.07), c: PAL.red, p: [0, 0.42, -0.72], r: [-0.18, 0, 0] });
    P.push({ g: box(0.62, 0.1, 0.5), c: PAL.red, p: [0, 0.0, -0.45] });
    // Achsen
    P.push({ g: cyl(0.045, 0.045, 1.3, 7), c: PAL.dark, p: [0, -0.26, -0.78], r: [0, 0, Math.PI / 2], flat: true });
    P.push({ g: cyl(0.045, 0.045, 1.3, 7), c: PAL.dark, p: [0, -0.26, 0.78], r: [0, 0, Math.PI / 2], flat: true });
    // Nägel
    for (const x of [-0.545, 0.545]) for (const z of [-0.85, 0.72]) P.push({ g: ball(0.035, 6, 5), c: PAL.metal, p: [x, 0.16, z], flat: true });
    this.chassis.add(cartoon(P));
  }

  private buildDriver() {
    const d = this.driver;
    d.position.set(0, 0.1, -0.42);
    d.add(cartoon([
      { g: capsule(0.23, 0.26), c: PAL.blue, p: [0, 0.3, 0] },
      { g: cyl(0.2, 0.22, 0.1, 12), c: PAL.orange, p: [0, 0.57, 0] },
      { g: capsule(0.08, 0.34), c: PAL.blue, p: [0.25, 0.36, 0.26], r: [1.25, 0, 0.12] },
      { g: capsule(0.08, 0.34), c: PAL.blue, p: [-0.25, 0.36, 0.26], r: [1.25, 0, -0.12] },
      { g: ball(0.1, 8, 6), c: PAL.cream, p: [0.21, 0.3, 0.52] },
      { g: ball(0.1, 8, 6), c: PAL.cream, p: [-0.21, 0.3, 0.52] },
    ]));
    const h = this.head;
    h.position.set(0, 0.68, 0.02);
    h.add(cartoon([
      { g: ball(0.27, 16, 12), c: PAL.skin, p: [0, 0.2, 0] },
      { g: new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), c: PAL.orange, p: [0, 0.23, -0.02], r: [-0.18, 0, 0] },
      { g: ball(0.09, 8, 6), c: PAL.orange, p: [0.27, 0.14, -0.02] },
      { g: ball(0.09, 8, 6), c: PAL.orange, p: [-0.27, 0.14, -0.02] },
      { g: ball(0.075, 10, 8), c: 0xff9e7a, p: [0, 0.16, 0.28] },
      // Fliegerbrille + große Augen
      { g: cyl(0.105, 0.105, 0.08, 14), c: PAL.dark, p: [0.11, 0.26, 0.23], r: [Math.PI / 2, 0, 0.15] },
      { g: cyl(0.105, 0.105, 0.08, 14), c: PAL.dark, p: [-0.11, 0.26, 0.23], r: [Math.PI / 2, 0, -0.15] },
      { g: ball(0.085, 10, 8), c: PAL.white, p: [0.11, 0.26, 0.255], s: [1, 1, 0.5], flat: true },
      { g: ball(0.085, 10, 8), c: PAL.white, p: [-0.11, 0.26, 0.255], s: [1, 1, 0.5], flat: true },
      { g: ball(0.036, 8, 6), c: PAL.dark, p: [0.1, 0.25, 0.295], s: [1, 1, 0.4], flat: true },
      { g: ball(0.036, 8, 6), c: PAL.dark, p: [-0.1, 0.25, 0.295], s: [1, 1, 0.4], flat: true },
      { g: box(0.17, 0.05, 0.03), c: PAL.white, p: [0, 0.055, 0.235], r: [0.4, 0, 0], flat: true },
    ]));
    d.add(h);
    // Schal flattert hinterher
    for (let i = 0; i < 4; i++) {
      const s = cartoon([{ g: box(0.15 - i * 0.012, 0.045, 0.2), c: i % 2 ? PAL.cream : PAL.orange, p: [0, 0, -0.1] }]);
      if (i) { s.position.z = -0.19; this.scarf[i - 1].add(s); } else { s.position.set(0.08, 0.6, -0.2); d.add(s); }
      this.scarf.push(s);
    }
    this.chassis.add(d);
    // Lenkseil-Querholz
    this.bar.position.set(0, 0.4, 0.14);
    this.bar.add(cartoon([
      { g: cyl(0.04, 0.04, 0.62, 8), c: PAL.woodLight, r: [0, 0, Math.PI / 2] },
      { g: cyl(0.018, 0.018, 0.62, 5), c: PAL.cream, p: [0.26, -0.16, 0.26], r: [1.05, 0, 0] },
      { g: cyl(0.018, 0.018, 0.62, 5), c: PAL.cream, p: [-0.26, -0.16, 0.26], r: [1.05, 0, 0] },
    ]));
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
      const side = Math.sign(w.mount.x), o = side * 0.075, z = Math.PI / 2;
      const P: Piece[] = [
        { g: cyl(WHEEL_R, WHEEL_R, 0.13, 18), c: PAL.dark, r: [0, 0, z] },
        { g: cyl(WHEEL_R * 0.76, WHEEL_R * 0.76, 0.145, 16), c: i % 3 === 0 ? PAL.cream : PAL.yellow, r: [0, 0, z], flat: true },
        { g: cyl(0.09, 0.09, 0.22, 10), c: PAL.orange, r: [0, 0, z], flat: true },
      ];
      for (let k = 0; k < 3; k++) P.push({ g: box(0.02, WHEEL_R * 1.44, 0.07), c: PAL.woodDark, p: [o, 0, 0], r: [(k * Math.PI) / 3, 0, 0], flat: true });
      const m = cartoon(P);
      // leicht krumm montiert
      const spin = new THREE.Group();
      m.rotation.z = [0.05, -0.08, 0.03, 0.09][i];
      spin.add(m); steer.add(spin);
      steer.position.copy(w.mount);
      this.root.add(steer);
      this.wheels.push({ steer, spin });
    });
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
    const num = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ map: textTexture('7', { w: 128, h: 128, bg: '#fff1d6', fg: '#2b1d1a', size: 100 }) }));
    num.position.z = 0.045;
    add([0, 0.1, 1.16], [0.2, 0.2, 0.04], [{ g: cyl(0.23, 0.23, 0.07, 20), c: PAL.orange, r: [Math.PI / 2, 0, 0] }], 5.5, num);
    // Fahne an langer Stange
    add([-0.42, 0.2, -0.95], [0.05, 0.6, 0.2], [
      { g: cyl(0.022, 0.03, 1.5, 6), c: PAL.woodLight, p: [0, 0.75, 0] },
      { g: box(0.03, 0.32, 0.5), c: PAL.orange, p: [0, 1.32, -0.26] },
      { g: ball(0.06, 8, 6), c: PAL.yellow, p: [0, 1.52, 0] },
    ], 1.7);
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
    this.driver.rotation.set(k.boostTime > 0 ? -0.2 : 0.04, 0, this.lean);
    this.head.rotation.set(clamp(this.headX.x, -0.6, 0.6), clamp(-k.steer * 0.5, -0.6, 0.6), clamp(this.headZ.x, -0.5, 0.5) - this.lean * 0.5);
    this.bar.rotation.y = -k.steer * 0.55;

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
const _a = new THREE.Vector3(), _q = new THREE.Quaternion();
