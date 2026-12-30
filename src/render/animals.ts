import * as THREE from 'three';
import { rng } from '../core/math';
import type { Chickens } from '../race/chickens';
import type { Track } from '../track/track';
import { PAL, ball, box, cartoonInstances, cyl, type Piece } from './toon';

const hen = (body: number): Piece[] => [
  { g: ball(0.26, 10, 8), c: body, p: [0, 0.34, 0], s: [0.9, 0.9, 1.15] },
  { g: ball(0.15, 9, 7), c: body, p: [0, 0.62, 0.2] },
  { g: new THREE.ConeGeometry(0.17, 0.34, 7), c: body, p: [0, 0.5, -0.3], r: [-0.9, 0, 0] },
  { g: box(0.05, 0.13, 0.17), c: PAL.red, p: [0, 0.78, 0.18] },
  { g: new THREE.ConeGeometry(0.055, 0.14, 5), c: PAL.orange, p: [0, 0.61, 0.38], r: [Math.PI / 2, 0, 0] },
  { g: ball(0.045, 6, 5), c: PAL.red, p: [0, 0.51, 0.33], flat: true },
  { g: ball(0.03, 6, 4), c: PAL.dark, p: [0.1, 0.66, 0.29], flat: true },
  { g: ball(0.03, 6, 4), c: PAL.dark, p: [-0.1, 0.66, 0.29], flat: true },
  { g: cyl(0.02, 0.02, 0.2, 4), c: PAL.orange, p: [0.09, 0.08, 0], flat: true },
  { g: cyl(0.02, 0.02, 0.2, 4), c: PAL.orange, p: [-0.09, 0.08, 0], flat: true },
];
const wing = (c: number): Piece[] => [{ g: ball(0.17, 8, 6), c, p: [0.13, -0.05, -0.04], s: [0.85, 0.35, 1.15] }];

export class ChickenView {
  readonly group = new THREE.Group();
  private sets: { items: Chickens['list']; body: THREE.InstancedMesh; wings: THREE.InstancedMesh }[] = [];
  private o = new THREE.Object3D();
  private w = new THREE.Object3D();
  private m = new THREE.Matrix4();

  constructor(ch: Chickens) {
    for (const brown of [false, true]) {
      const items = ch.list.filter((c) => c.brown === brown);
      if (!items.length) continue;
      const a = cartoonInstances(hen(brown ? 0xd08a4a : 0xffffff), items.length, { dynamic: true });
      const b = cartoonInstances(wing(brown ? 0xb87338 : 0xf0ece4), items.length * 2, { dynamic: true, shadow: false });
      this.group.add(a.group, b.group);
      this.sets.push({ items, body: a.mesh, wings: b.mesh });
    }
    this.w.rotation.order = 'YXZ';
  }

  update(eye: THREE.Vector3) {
    for (const { items, body, wings } of this.sets) {
      let near = false;
      items.forEach((c, i) => {
        if (!near && Math.hypot(c.x - eye.x, c.z - eye.z) < 170) near = true;
        const o = this.o, run = c.mode === 1, fly = c.mode === 2;
        // picken: Kopf runter; rennen: wackeln; fliegen: trudeln
        const peck = c.mode === 0 ? Math.max(0, Math.sin(c.phase * 1.3) * Math.sin(c.phase * 5.1)) * 0.75 : 0;
        o.position.set(c.x, c.y + (run ? Math.abs(Math.sin(c.phase * 19)) * 0.09 : 0) + (fly ? 0.1 : 0), c.z);
        o.rotation.set(fly ? Math.sin(c.spin) * 0.7 : peck, c.yaw + (fly ? c.spin : 0), run ? Math.sin(c.phase * 19) * 0.22 : 0, 'YXZ');
        o.scale.setScalar(1.15); o.updateMatrix(); body.setMatrixAt(i, o.matrix);
        const flap = fly ? Math.sin(c.phase * 38) * 1.0 + 0.35 : run ? Math.sin(c.phase * 30) * 0.5 + 0.4 : -0.85;
        for (const d of [0, 1]) {
          const w = this.w;
          w.position.set(d ? -0.19 : 0.19, 0.42, 0);
          w.rotation.set(0, 0, d ? -flap : flap); w.scale.set(d ? 1 : 1, 1, 1);
          if (d) w.rotation.y = Math.PI; else w.rotation.y = 0;
          if (d) w.rotation.z = flap;
          w.updateMatrix();
          wings.setMatrixAt(i * 2 + d, this.m.multiplyMatrices(o.matrix, w.matrix));
        }
      });
      body.parent!.visible = wings.parent!.visible = near;
      if (near) { body.instanceMatrix.needsUpdate = true; wings.instanceMatrix.needsUpdate = true; }
    }
  }
}

/** Jubelnde Zuschauer an Start, Schanze und Ziel. */
export class CrowdView {
  readonly group = new THREE.Group();
  private sets: { mesh: THREE.InstancedMesh; base: { x: number; y: number; z: number; yaw: number; ph: number; sc: number }[] }[] = [];
  private o = new THREE.Object3D();

  constructor(track: Track) {
    const r = rng(12), shirts = [PAL.orange, PAL.blue, PAL.yellow, PAL.teal, PAL.red], hair = [0x5a3a26, 0xf0c04a, 0x2b1d1a, 0xc4562c, 0xd9dde3];
    const { startS, finishS } = track.def;
    shirts.forEach((c, k) => {
      const base: { x: number; y: number; z: number; yaw: number; ph: number; sc: number }[] = [];
      for (const [s0, s1, n] of [[startS - 14, startS + 22, 4], [finishS - 34, finishS + 26, 8]]) for (let i = 0; i < n; i++) {
        const s = s0 + r() * (s1 - s0), side = r() < 0.5 ? -1 : 1, p = track.pos(s, side * (track.at(s).hw + 2.4 + r() * 2.6));
        base.push({ x: p.x, y: p.y, z: p.z, yaw: p.heading - side * Math.PI / 2 + (r() - 0.5) * 0.8, ph: r() * 6, sc: 0.85 + r() * 0.3 });
      }
      const pcs: Piece[] = [
        { g: new THREE.CapsuleGeometry(0.26, 0.5, 3, 9), c, p: [0, 0.85, 0] },
        { g: cyl(0.2, 0.17, 0.5, 8), c: 0x4a5a7a, p: [0, 0.28, 0] },
        { g: ball(0.24, 10, 8), c: PAL.skin, p: [0, 1.52, 0] },
        { g: new THREE.SphereGeometry(0.26, 10, 6, 0, 6.29, 0, 1.6), c: hair[k], p: [0, 1.55, -0.02], r: [-0.3, 0, 0] },
        { g: new THREE.CapsuleGeometry(0.07, 0.4, 2, 6), c, p: [0.34, 1.35, 0], r: [0, 0, -0.45] },
        { g: new THREE.CapsuleGeometry(0.07, 0.4, 2, 6), c, p: [-0.34, 1.35, 0], r: [0, 0, 0.45] },
        { g: ball(0.035, 5, 4), c: PAL.dark, p: [0.09, 1.54, 0.22], flat: true },
        { g: ball(0.035, 5, 4), c: PAL.dark, p: [-0.09, 1.54, 0.22], flat: true },
      ];
      const { group, mesh } = cartoonInstances(pcs, base.length, { dynamic: true });
      this.group.add(group);
      this.sets.push({ mesh, base });
    });
  }

  update(t: number, eye: THREE.Vector3) {
    for (const { mesh, base } of this.sets) {
      let near = false;
      base.forEach((b, i) => {
        if (Math.hypot(b.x - eye.x, b.z - eye.z) < 190) near = true;
        const j = Math.abs(Math.sin(t * 5 + b.ph));
        this.o.position.set(b.x, b.y - 0.05 + j * 0.28, b.z);
        this.o.rotation.set(0, b.yaw, Math.sin(t * 5 + b.ph) * 0.1);
        this.o.scale.set(b.sc * (1.06 - j * 0.08), b.sc * (0.94 + j * 0.1), b.sc);
        this.o.updateMatrix(); mesh.setMatrixAt(i, this.o.matrix);
      });
      mesh.parent!.visible = near;
      if (near) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
