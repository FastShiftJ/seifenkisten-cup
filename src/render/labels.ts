import * as THREE from 'three';
import type { Racer } from '../race/race';

function canvasSprite(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false }));
  s.userData.asp = h / w;
  return s;
}
const font = (n: number) => `${n}px "Lilita One", "Arial Black", sans-serif`;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Namensschild und Sprechblase über einem Gegner. */
export class Label {
  private tag: THREE.Sprite;
  private bubble: THREE.Sprite | null = null;
  private left = 0;
  private cool = 0;

  constructor(private scene: THREE.Scene, racer: Racer) {
    const { name, look } = racer;
    this.tag = canvasSprite(512, 96, (x) => {
      x.font = font(50);
      const w = x.measureText(name).width + 84;
      x.fillStyle = '#fff4df'; x.strokeStyle = '#2b1d1a'; x.lineWidth = 7;
      x.beginPath(); x.roundRect(256 - w / 2, 10, w, 76, 34); x.fill(); x.stroke();
      x.fillStyle = hex(look.main); x.lineWidth = 5;
      x.beginPath(); x.arc(256 - w / 2 + 34, 48, 15, 0, 7); x.fill(); x.stroke();
      x.fillStyle = '#2b1d1a'; x.textBaseline = 'middle'; x.fillText(name, 256 - w / 2 + 60, 51);
    });
    this.tag.renderOrder = 24;
    scene.add(this.tag);
  }

  say(text: string, force = false) {
    if (this.cool > 0 && !force) return false;
    this.clear();
    this.bubble = canvasSprite(640, 230, (x) => {
      let size = 74;
      do { x.font = font(size); size -= 4; } while (x.measureText(text).width > 540);
      const w = x.measureText(text).width + 80;
      x.fillStyle = '#ffffff'; x.strokeStyle = '#2b1d1a'; x.lineWidth = 11; x.lineJoin = 'round';
      const l = 320 - w / 2, r = 320 + w / 2;
      x.beginPath();
      x.moveTo(l + 40, 16); x.lineTo(r - 40, 16); x.quadraticCurveTo(r, 16, r, 56); x.lineTo(r, 116); x.quadraticCurveTo(r, 156, r - 40, 156);
      x.lineTo(350, 156); x.lineTo(312, 216); x.lineTo(300, 156); x.lineTo(l + 40, 156); x.quadraticCurveTo(l, 156, l, 116); x.lineTo(l, 56); x.quadraticCurveTo(l, 16, l + 40, 16);
      x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#2b1d1a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 320, 89);
    });
    this.bubble.renderOrder = 26;
    this.scene.add(this.bubble);
    this.left = 1.9; this.cool = 6;
    return true;
  }

  clear() {
    if (!this.bubble) return;
    this.scene.remove(this.bubble);
    this.bubble.material.map?.dispose(); this.bubble.material.dispose();
    this.bubble = null;
  }

  update(root: THREE.Object3D, cam: THREE.PerspectiveCamera, dt: number, tags: boolean) {
    this.cool -= dt;
    if (this.bubble && (this.left -= dt) <= 0) this.clear();
    const d = cam.position.distanceTo(root.position);
    const k = Math.tan((cam.fov * Math.PI) / 360) * d * Math.min(1, cam.aspect + 0.25);
    const front = _v.copy(root.position).sub(cam.position).dot(cam.getWorldDirection(_w)) > 1.5;
    this.tag.visible = tags && !this.bubble && front && d < 42 && d > 5;
    this.tag.material.opacity = Math.min(1, (42 - d) / 10);
    const y = root.position.y + 1.75;
    this.tag.position.set(root.position.x, y + k * 0.045, root.position.z);
    this.tag.scale.set(k * 0.38, k * 0.38 * this.tag.userData.asp, 1);
    if (this.bubble) {
      this.bubble.visible = front && d < 60;
      const pop = Math.min(1, (1.9 - this.left) * 9), s = k * 0.72 * pop;
      this.bubble.position.set(root.position.x, y + k * 0.15, root.position.z);
      this.bubble.scale.set(s, s * this.bubble.userData.asp, 1);
    }
  }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
