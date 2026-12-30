import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import type { Kart } from '../physics/kart';
import type { Track } from '../track/track';

export class ChaseCamera {
  readonly cam = new THREE.PerspectiveCamera(62, 1, 0.3, 1000);
  /** 0 = nah, 1 = weit */
  zoom = 0.4;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private yaw = 0;
  private pitch = 0;
  private y = 0;
  private shake = 0;
  private fov = 62;
  private t = 0;

  constructor(private track: Track) {}

  snap(k: Kart) {
    this.yaw = Math.atan2(k.fwd.x, k.fwd.z);
    this.pitch = k.fwd.y;
    this.y = k.pos.y;
    this.shake = 0;
  }
  bump(f: number) { if (!this.calm) this.shake = Math.min(1, this.shake + f); }

  update(k: Kart, root: THREE.Object3D, dt: number) {
    this.t += dt;
    const p = root.position, sp = Math.hypot(k.vel.x, k.vel.z);
    const face = Math.atan2(k.fwd.x, k.fwd.z);
    // Zwischen Blickrichtung und Fahrtrichtung: im Drift sieht man die Kiste schräg
    const move = sp > 4 ? Math.atan2(k.vel.x, k.vel.z) : face;
    const mix = sp > 4 && k.speed > 0 ? 0.6 : 0;
    const want = face + wrapAngle(move - face) * mix;
    this.yaw += wrapAngle(want - this.yaw) * damp(5.5, dt);
    const slope = k.grounded ? k.fwd.y : clamp(k.vel.y / Math.max(sp, 8), -0.4, 0.2);
    this.pitch = lerp(this.pitch, clamp(slope, -0.45, 0.25), damp(3, dt));
    this.y = lerp(this.y, p.y, damp(k.grounded ? 16 : 11, dt));

    const portrait = clamp(1.25 / this.cam.aspect, 1, 1.7);
    const dist = lerp(4.6, 7.6, this.zoom) * (1 + clamp(sp / 34, 0, 1) * 0.12) * portrait;
    const h = lerp(1.75, 3.0, this.zoom) * portrait;
    const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    const c = this.cam.position;
    c.set(p.x - sx * dist, this.y + h - this.pitch * dist * 0.9, p.z - sz * dist);
    c.y = Math.max(c.y, this.track.heightAt(c.x, c.z) + 0.9);
    this.cam.up.set(0, 1, 0);
    const look = _v.set(p.x + sx * 5, this.y + 0.75 + this.pitch * 5, p.z + sz * 5);
    if (this.shake > 0.001) {
      const s = this.shake * this.shake * 0.5, t = this.t;
      c.x += Math.sin(t * 61) * s; c.y += Math.sin(t * 73 + 1) * s; look.y += Math.sin(t * 57 + 2) * s;
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    this.cam.lookAt(look);
    const f = 60 + (this.calm ? 4 : clamp((sp - 8) / 26, 0, 1) * 15 + (k.boostTime > 0 ? 7 : 0));
    this.fov = lerp(this.fov, f, damp(4, dt));
    if (Math.abs(this.cam.fov - this.fov) > 0.02) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
}
const _v = new THREE.Vector3();
