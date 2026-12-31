import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Kart } from '../physics/kart';
import { outlineMat, textTexture } from './toon';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; g: number }
const MAX = 320;

/** Comic-Staubwölkchen, Driftspuren, Lautmalerei und Tempolinien. */
export class Effects {
  private parts: P[] = [];
  private head = 0;
  private mesh: THREE.InstancedMesh;
  private line: THREE.InstancedMesh;
  private o = new THREE.Object3D();
  private c = new THREE.Color();
  private emit = 0;

  private skid: THREE.Mesh;
  private skidPos: Float32Array;
  private skidI = 0;
  private skidLast: (THREE.Vector3 | null)[] = [null, null];

  private words: { s: THREE.Sprite; age: number; v: number }[] = [];
  private tex = new Map<string, THREE.Texture>();

  private streaks: THREE.InstancedMesh;
  private streakZ: { a: number; r: number; z: number; l: number }[] = [];
  private streakAmt = 0;

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private dust = 0xf7e2b8, private grass = 0xc8ee8e) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX);
    this.line = new THREE.InstancedMesh(g, outlineMat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.line.instanceMatrix = this.mesh.instanceMatrix;
    this.o.scale.setScalar(0); this.o.updateMatrix();
    for (let i = 0; i < MAX; i++) {
      this.parts.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 0, size: 0, g: 0 });
      this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i, this.c.set(0xffffff));
    }
    this.mesh.frustumCulled = this.line.frustumCulled = false;
    scene.add(this.mesh, this.line);

    const n = 420;
    this.skidPos = new Float32Array(n * 6 * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.skid = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x6b4327, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.skid.frustumCulled = false;
    scene.add(this.skid);

    this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false, fog: false }), 26);
    this.streaks.frustumCulled = false; this.streaks.renderOrder = 20;
    for (let i = 0; i < 26; i++) this.streakZ.push({ a: (i / 26) * 6.28 + Math.random() * 0.2, r: 3.1 + Math.random() * 1.6, z: -Math.random() * 14, l: 1 + Math.random() * 2 });
    camera.add(this.streaks);
  }

  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color = 0xfff6e3, g = -1.5) {
    const i = this.head; this.head = (this.head + 1) % MAX;
    Object.assign(this.parts[i], { x, y, z, vx, vy, vz, size, life, age: 0, g });
    this.mesh.setColorAt(i, this.c.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  burst(p: THREE.Vector3, n: number, speed: number, size: number, color?: number, g?: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = speed * (0.4 + Math.random() * 0.6);
      this.puff(p.x, p.y, p.z, Math.cos(a) * s, 1 + Math.random() * s * 0.7, Math.sin(a) * s, size * (0.6 + Math.random() * 0.7), 0.45 + Math.random() * 0.4, color, g);
    }
  }

  /** "KRACH!" */
  word(text: string, p: THREE.Vector3, color = '#ff8a1f', size = 2.6) {
    const key = text + color;
    let t = this.tex.get(key);
    if (!t) { t = textTexture(text, { w: 512, h: 320, size: text.length > 6 ? 84 : 108, burst: color, stroke: '#2b1d1a' }); this.tex.set(key, t); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false, rotation: (Math.random() - 0.5) * 0.4 }));
    s.position.copy(p); s.position.y += 1.7; s.renderOrder = 30;
    s.userData.size = size; s.scale.setScalar(0.01);
    this.scene.add(s);
    this.words.push({ s, age: 0, v: 1.4 });
  }

  /** Sparsamer Staub für Gegner. */
  trail(k: Kart, root: THREE.Object3D, dt: number) {
    if (!k.grounded || k.speed < 5 || root.position.distanceTo(this.camera.position) > 45) return;
    const rate = k.drifting ? 16 : k.where.onRoad ? 4 : 12;
    if (Math.random() > rate * dt) return;
    const wh = k.wheels[Math.random() < 0.5 ? 2 : 3];
    const w = _v.set(wh.mount.x, wh.mount.y - wh.drop - 0.25, wh.mount.z - 0.2).applyMatrix4(root.matrixWorld);
    this.puff(w.x, w.y, w.z, k.vel.x * 0.25, 1.2, k.vel.z * 0.25, k.drifting ? 0.2 : 0.14, 0.5, k.drifting ? [0xfff6e3, 0xffd23c, 0xff8a1f][k.driftLevel] : k.where.onRoad ? this.dust : this.grass);
  }

  update(kart: Kart, root: THREE.Object3D, dt: number) {
    // --- Staub von den Rädern
    const lvl = kart.driftLevel;
    if (kart.grounded && !kart.frozen && kart.speed > 4) {
      const rate = kart.drifting ? 46 : kart.where.onRoad ? kart.speed * 0.35 : kart.speed * 1.3;
      this.emit += rate * dt;
      while (this.emit > 1) {
        this.emit--;
        const wh = kart.wheels[2 + Math.floor(Math.random() * 2)];
        const w = _v.set(wh.mount.x, wh.mount.y - wh.drop - 0.25, wh.mount.z - 0.2).applyMatrix4(root.matrixWorld);
        const col = kart.drifting ? [0xfff6e3, 0xffd23c, 0xff8a1f][lvl] : kart.where.onRoad ? this.dust : this.grass;
        const r = () => (Math.random() - 0.5) * 2;
        this.puff(w.x, w.y, w.z, kart.vel.x * 0.25 + r(), 0.8 + Math.random() * 1.2, kart.vel.z * 0.25 + r(), kart.drifting ? 0.2 + lvl * 0.03 : 0.13, 0.35 + Math.random() * 0.3, col);
      }
    }
    if (kart.boostTime > 0) {
      const w = _v.set(0.34, 0.1, -1.35).applyMatrix4(root.matrixWorld);
      this.puff(w.x, w.y, w.z, kart.vel.x * 0.4, 0.5, kart.vel.z * 0.4, 0.17, 0.3, Math.random() < 0.5 ? 0xff8a1f : 0xffd23c, 1);
    }
    if (kart.foamTime > 0) for (let i = 0; i < 2; i++) {
      const w = _v.set((Math.random() - 0.5) * 0.4, 0.25, -1.4).applyMatrix4(root.matrixWorld), r = () => (Math.random() - 0.5) * 5;
      this.puff(w.x, w.y, w.z, kart.vel.x * 0.3 + r(), 1 + Math.random() * 2, kart.vel.z * 0.3 + r(), 0.2, 0.3, 0xffffff, 0.5);
    }
    for (let i = 0; i < MAX; i++) {
      const p = this.parts[i];
      if (p.age >= p.life) { if (p.size) { p.size = 0; this.o.scale.setScalar(0); this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix); } continue; }
      p.age += dt;
      const t = Math.min(1, p.age / p.life), damp = Math.exp(-2.5 * dt);
      p.vx *= damp; p.vz *= damp; p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      this.o.position.set(p.x, p.y, p.z);
      // direkt vor der Linse schrumpfen, damit nichts die Sicht verdeckt
      const near = clamp((this.o.position.distanceTo(this.camera.position) - 2.8) / 3, 0, 1);
      this.o.scale.setScalar(Math.max(0, near * p.size * Math.min(1, t * 6 + 0.3) * (t < 0.4 ? 1 + t : 1.4 * (1 - (t - 0.4) / 0.6))));
      this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    // --- Driftspuren
    [2, 3].forEach((wi, k) => {
      const wh = kart.wheels[wi];
      if (!kart.drifting || !wh.grounded) { this.skidLast[k] = null; return; }
      const p = new THREE.Vector3(wh.mount.x, wh.mount.y - wh.drop - 0.33, wh.mount.z).applyMatrix4(root.matrixWorld);
      const q = this.skidLast[k];
      if (!q) { this.skidLast[k] = p; return; }
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d < 0.35) return;
      const nx = (-dz / d) * 0.09, nz = (dx / d) * 0.09, a = this.skidPos, o = this.skidI * 18, y = 0.03;
      const pt = [q.x - nx, q.y + y, q.z - nz, q.x + nx, q.y + y, q.z + nz, p.x + nx, p.y + y, p.z + nz, q.x - nx, q.y + y, q.z - nz, p.x + nx, p.y + y, p.z + nz, p.x - nx, p.y + y, p.z - nz];
      if (d < 4) a.set(pt, o);
      this.skidI = (this.skidI + 1) % (a.length / 18);
      this.skid.geometry.attributes.position.needsUpdate = true;
      this.skidLast[k] = p;
    });

    // --- Wörter ploppen auf
    this.words = this.words.filter((w) => {
      w.age += dt;
      const t = w.age, pop = t < 0.12 ? (t / 0.12) * 1.25 : t < 0.2 ? 1.25 - ((t - 0.12) / 0.08) * 0.25 : t > 0.75 ? Math.max(0, 1 - (t - 0.75) / 0.15) : 1;
      const s = w.s.userData.size * Math.max(pop, 0.001);
      w.s.scale.set(s, s * 0.625, 1);
      w.s.position.addScaledVector(kart.vel, dt * 0.85); w.s.position.y += w.v * dt;
      if (t > 0.9) { this.scene.remove(w.s); w.s.material.dispose(); return false; }
      return true;
    });

    // --- Tempolinien
    const want = clamp((kart.speed - 23) / 9, 0, 0.55) + (kart.boostTime > 0 || kart.foamTime > 0 ? 0.5 : 0) + (kart.sailing ? 0.25 : 0) + kart.draft * 0.5;
    this.streakAmt += (Math.min(1, want) - this.streakAmt) * Math.min(1, dt * 6);
    this.streaks.visible = this.streakAmt > 0.03;
    if (this.streaks.visible) {
      const asp = clamp(this.camera.aspect, 0.6, 1.8);
      this.streakZ.forEach((s, i) => {
        s.z += (24 + kart.speed) * dt;
        if (s.z > -2) { s.z = -13 - Math.random() * 5; s.a = Math.random() * 6.28; }
        this.o.position.set(Math.cos(s.a) * s.r * asp, Math.sin(s.a) * s.r, s.z);
        this.o.rotation.set(0, 0, 0); this.o.scale.set(0.022 * this.streakAmt, 0.022 * this.streakAmt, s.l); this.o.updateMatrix();
        this.streaks.setMatrixAt(i, this.o.matrix);
      });
      this.streaks.instanceMatrix.needsUpdate = true;
    }
  }

  clear() {
    this.skidPos.fill(0); this.skid.geometry.attributes.position.needsUpdate = true;
    for (const p of this.parts) p.life = 0;
    for (const w of this.words) this.scene.remove(w.s);
    this.words = []; this.skidLast = [null, null];
  }
}
const _v = new THREE.Vector3();
