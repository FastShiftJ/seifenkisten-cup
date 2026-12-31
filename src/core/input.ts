import type { KartInput } from '../physics/kart';
import { clamp } from './math';

type Action = 'restart' | 'respawn' | 'pause' | 'tuning' | 'confirm';

/** Tastatur + Touch in einer Eingabe. Touch: linker Daumen lenkt, rechter bremst/driftet. */
export class Input {
  readonly state: KartInput = { steer: 0, brake: false, drift: false, extra: false };
  onAction: (a: Action) => void = () => {};
  onTouchUsed: () => void = () => {};
  private keys = new Set<string>();
  private stickId = -1;
  private x0 = 0;
  private touchSteer = 0;
  private held = { brake: new Set<number>(), drift: new Set<number>(), extra: new Set<number>() };

  constructor(private pad: HTMLElement, private knob: HTMLElement, private base: HTMLElement, btn: { brake: HTMLElement; drift: HTMLElement; extra: HTMLElement }) {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
      if (/^(Arrow|Space)/.test(e.code) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const a: Record<string, Action> = { KeyR: 'restart', Backspace: 'respawn', Escape: 'pause', KeyP: 'pause', KeyT: 'tuning', Enter: 'confirm' };
      if (a[e.code] && !(e.code === 'Enter' && e.target instanceof HTMLButtonElement)) this.onAction(a[e.code]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());

    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.onTouchUsed(); }, true);
    pad.addEventListener('pointerdown', (e) => {
      if (this.stickId >= 0) return;
      e.preventDefault();
      this.stickId = e.pointerId; this.x0 = e.clientX; this.touchSteer = 0;
      pad.setPointerCapture(e.pointerId);
      const r = pad.getBoundingClientRect();
      base.style.left = `${e.clientX - r.left}px`; base.style.top = `${e.clientY - r.top}px`; base.style.bottom = 'auto';
      base.classList.add('on');
      this.drawKnob();
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      const R = 62;
      let dx = e.clientX - this.x0;
      // Nullpunkt wandert mit, wenn man über den Rand zieht: Gegenlenken wirkt sofort
      if (Math.abs(dx) > R) { this.x0 = e.clientX - Math.sign(dx) * R; dx = Math.sign(dx) * R; }
      const v = dx / R, d = Math.max(0, Math.abs(v) - 0.06) / 0.94;
      this.touchSteer = Math.sign(v) * Math.pow(d, 1.25);
      this.drawKnob();
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.dropStick();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(t, up);

    for (const k of ['brake', 'drift', 'extra'] as const) {
      const el = btn[k], set = this.held[k];
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); set.add(e.pointerId); el.setPointerCapture(e.pointerId); el.classList.add('on'); });
      const off = (e: PointerEvent) => { set.delete(e.pointerId); if (!set.size) el.classList.remove('on'); };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(t, off);
    }
    // iOS: kein Zoomen, Scrollen, Kontextmenü
    for (const t of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(t, (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest?.('.scroll')) e.preventDefault(); }, { passive: false });
  }

  private dropStick() {
    this.stickId = -1; this.touchSteer = 0;
    this.base.classList.remove('on');
    this.base.removeAttribute('style');
    this.drawKnob();
  }
  private drawKnob() { this.knob.style.transform = `translate(${this.touchSteer * 44}px, 0)`; }

  release() {
    this.keys.clear();
    this.held.brake.clear(); this.held.drift.clear(); this.held.extra.clear();
    this.pad.parentElement?.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    this.dropStick();
  }

  read(): KartInput {
    const k = this.keys, s = this.state;
    const kb = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    s.steer = clamp(kb + this.touchSteer, -1, 1);
    s.brake = k.has('ArrowDown') || k.has('KeyS') || this.held.brake.size > 0;
    s.drift = k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight') || this.held.drift.size > 0;
    s.extra = k.has('ArrowUp') || k.has('KeyW') || k.has('KeyE') || this.held.extra.size > 0;
    return s;
  }
}
