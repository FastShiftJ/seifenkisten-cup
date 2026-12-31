import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { lookOf, type Build } from '../game/parts';
import type { Kart } from '../physics/kart';
import { KartModel, disposeTree, showcaseKart } from './kartModel';
import { PAL, ball, box, cartoon, cyl, textTexture, type Piece } from './toon';

/** Der Schuppen: Kiste auf der Drehscheibe, Werkzeugwand, Gerümpel. */
export class Garage {
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  private kart: Kart = showcaseKart();
  private world = new RAPIER.World({ x: 0, y: -9, z: 0 });
  private model: KartModel | null = null;
  private table = new THREE.Group();
  private angle = 0.6;
  private spin = 0;
  private pop = 0;
  private t = 0;

  constructor() {
    const { scene } = this;
    scene.background = new THREE.Color(0xf4c078);
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
    sun.position.set(-4, 8, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 24 });
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
    scene.add(sun, new THREE.HemisphereLight(0xfff2dc, 0xe8b57a, 1.4));

    const P: Piece[] = [{ g: box(40, 0.3, 24), c: 0xd99a5b, p: [0, -0.16, 0], flat: true }];
    for (let i = 0; i < 27; i++) P.push({ g: box(1.44, 9, 0.2), c: i % 3 ? (i % 2 ? 0xe9ad68 : 0xf0b974) : 0xdf9f58, p: [(i - 13) * 1.5, 4.4, -4.2 - (i % 2) * 0.05] });
    P.push({ g: box(40, 0.35, 0.3), c: PAL.woodDark, p: [0, 4.6, -4] });
    // Fenster mit Bergblick
    P.push({ g: box(2.6, 2, 0.12), c: 0x8fd6f5, p: [3.9, 2.9, -4.02], flat: true }, { g: new THREE.ConeGeometry(0.75, 1.2, 4), c: 0xffffff, p: [3.5, 2.5, -4], s: [1, 1, 0.05], flat: true }, { g: new THREE.ConeGeometry(0.9, 0.9, 4), c: 0x7ecb44, p: [4.4, 2.35, -3.98], s: [1, 1, 0.05], flat: true });
    for (const [x, y, w, h] of [[3.9, 3.95, 2.9, 0.16], [3.9, 1.85, 2.9, 0.16], [2.55, 2.9, 0.16, 2.2], [5.25, 2.9, 0.16, 2.2], [3.9, 2.9, 0.1, 2]]) P.push({ g: box(w, h, 0.2), c: PAL.cream, p: [x, y, -3.95] });
    // Werkzeugwand: Säge, Hammer, Schlüssel
    P.push({ g: box(3.2, 1.7, 0.08), c: 0x25a896, p: [-3.6, 2.9, -4] });
    P.push({ g: box(1.1, 0.26, 0.04), c: PAL.metal, p: [-4.3, 3.2, -3.9], r: [0, 0, -0.1] }, { g: box(0.3, 0.34, 0.08), c: PAL.orange, p: [-4.95, 3.27, -3.88] });
    P.push({ g: box(0.09, 0.95, 0.07), c: PAL.woodLight, p: [-3.3, 2.8, -3.88] }, { g: box(0.44, 0.2, 0.16), c: PAL.metal, p: [-3.3, 3.32, -3.88] });
    P.push({ g: box(0.13, 0.85, 0.05), c: PAL.metal, p: [-2.6, 2.85, -3.88], r: [0, 0, 0.2] }, { g: new THREE.TorusGeometry(0.14, 0.05, 6, 14), c: PAL.metal, p: [-2.7, 3.33, -3.88] });
    // Reifenstapel, Fass, Kisten
    for (let i = 0; i < 4; i++) P.push({ g: new THREE.TorusGeometry(0.46, 0.19, 8, 18), c: i % 2 ? PAL.dark : 0x4a3d3f, p: [3.5 + (i % 2) * 0.07, 0.2 + i * 0.37, -2.7], r: [Math.PI / 2, 0, 0] });
    P.push({ g: cyl(0.5, 0.5, 1.3, 16), c: 0x2f8fe0, p: [5, 0.65, -2.9] }, { g: cyl(0.53, 0.53, 0.09, 16), c: PAL.cream, p: [5, 0.95, -2.9] }, { g: cyl(0.53, 0.53, 0.09, 16), c: PAL.cream, p: [5, 0.35, -2.9] });
    P.push({ g: box(1.2, 0.9, 0.9), c: PAL.wood, p: [-3.9, 0.45, -2.9], r: [0, 0.2, 0] }, { g: box(0.8, 0.6, 0.7), c: PAL.woodLight, p: [-3.8, 1.2, -2.9], r: [0, -0.2, 0] }, { g: ball(0.23, 10, 8), c: PAL.red, p: [-3.8, 1.7, -2.9] });
    P.push({ g: cyl(0.02, 0.02, 2.4, 5), c: PAL.dark, p: [0, 5, -1] }, { g: new THREE.ConeGeometry(0.55, 0.4, 14), c: PAL.orange, p: [0, 3.75, -1] }, { g: ball(0.16, 8, 6), c: PAL.yellow, p: [0, 3.55, -1], flat: true });
    scene.add(cartoon(P));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), new THREE.MeshBasicMaterial({ map: textTexture('SCHRAUBERSCHUPPEN', { w: 1024, h: 256, bg: '#ff8a1f', fg: '#ffffff', stroke: '#2b1d1a', size: 88 }) }));
    sign.position.set(0, 3.1, -3.86); sign.rotation.z = -0.03; scene.add(sign);
    this.table.add(cartoon([{ g: cyl(1.75, 1.85, 0.2, 30), c: PAL.woodDark, p: [0, 0.1, 0] }, { g: cyl(1.6, 1.6, 0.03, 30), c: PAL.orange, p: [0, 0.21, 0], flat: true }, { g: cyl(1.42, 1.42, 0.03, 30), c: 0xe9ad68, p: [0, 0.22, 0], flat: true }]));
    scene.add(this.table);
  }

  show(b: Build, animate = false) {
    this.model?.dispose();
    this.model = new KartModel(this.scene, this.kart, this.world, lookOf(b));
    if (animate) { this.pop = 1; this.spin = 5; }
  }
  /** Extra vorführen, wenn es ausgewählt wird */
  demo(kind: string) { this.kart.sailing = kind === 'sail'; }

  resize(w: number, h: number) {
    const wide = w > h;
    this.cam.aspect = w / Math.max(1, h);
    // Kiste neben bzw. über die Teile-Tafel rücken
    this.cam.setViewOffset(1000 * this.cam.aspect, 1000, wide ? 0.2 * 1000 * this.cam.aspect : 0, wide ? 0 : 300, 1000 * this.cam.aspect, 1000);
    this.cam.position.set(0, 2.1, wide ? 6.6 : 9.4); this.cam.lookAt(0, 0.95, 0);
    this.cam.updateProjectionMatrix();
  }

  update(dt: number) {
    this.t += dt;
    this.pop = Math.max(0, this.pop - dt * 2.4);
    this.spin += (0.45 - this.spin) * Math.min(1, dt * 2.5);
    this.angle += dt * this.spin;
    const k = this.kart, hop = Math.sin(this.pop * Math.PI) * 0.35;
    k.pos.set(0, 0.86 + hop, 0); k.prevPos.copy(k.pos);
    k.quat.setFromAxisAngle(Y, this.angle); k.prevQuat.copy(k.quat);
    k.fwd.set(0, 0, 1).applyQuaternion(k.quat);
    k.steer = Math.sin(this.t * 1.3) * 0.5;
    this.table.rotation.y = this.angle;
    this.model?.update(1, dt);
    this.model?.root.scale.setScalar(1 + Math.sin(this.pop * Math.PI * 2) * 0.12);
  }
  dispose() { this.model?.dispose(); disposeTree(this.scene); this.world.free(); }
}
const Y = new THREE.Vector3(0, 1, 0);
