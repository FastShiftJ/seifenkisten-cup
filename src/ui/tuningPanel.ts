import { DEFAULT_TUNING, type Tuning } from '../physics/tuning';
import { load, save } from '../core/store';

type Key = keyof Tuning | 'zoom';
interface Slider { k: Key; name: string; lo: string; hi: string; min: number; max: number }

const SLIDERS: Slider[] = [
  { k: 'steerG', name: 'Kurven', lo: 'weite Bögen', hi: 'enge Bögen', min: 11, max: 30 },
  { k: 'steerResponse', name: 'Lenkgefühl', lo: 'träge', hi: 'direkt', min: 3.5, max: 16 },
  { k: 'grip', name: 'Haftung', lo: 'rutschig', hi: 'klebt', min: 3, max: 22 },
  { k: 'drag', name: 'Höchsttempo', lo: 'gemütlich', hi: 'rasend', min: 0.0125, max: 0.0035 },
  { k: 'slopeBoost', name: 'Hangschub', lo: 'rollt an', hi: 'schießt los', min: 0, max: 1.6 },
  { k: 'driftTurn', name: 'Drift-Kurve', lo: 'sanft', hi: 'scharf', min: 12, max: 28 },
  { k: 'driftAngle', name: 'Drift-Winkel', lo: 'flach', hi: 'quer', min: 12, max: 45 },
  { k: 'boost', name: 'Drift-Schub', lo: 'wenig', hi: 'viel', min: 0, max: 20 },
  { k: 'brake', name: 'Bremse', lo: 'weich', hi: 'bissig', min: 6, max: 28 },
  { k: 'gravity', name: 'Sprünge', lo: 'lang, schwebend', hi: 'kurz, satt', min: 9, max: 26 },
  { k: 'springSag', name: 'Federung', lo: 'hart', hi: 'weich', min: 0.045, max: 0.17 },
  { k: 'springDamp', name: 'Nachfedern', lo: 'viel', hi: 'keins', min: 0.12, max: 0.9 },
  { k: 'wobble', name: 'Gewackel', lo: 'steif', hi: 'klapprig', min: 0, max: 2.4 },
  { k: 'zoom', name: 'Kamera', lo: 'nah', hi: 'weit', min: 0, max: 1 },
];
const DEF: Record<Key, number> = { ...DEFAULT_TUNING, zoom: 0.4 };

/** Regler von 0-100; 50 ist nicht zwingend der Standard, die Marke zeigt den Wert. */
export class TuningPanel {
  readonly values: Record<Key, number> = { ...DEF };
  private rows = new Map<Key, { input: HTMLInputElement; out: HTMLElement }>();

  constructor(root: HTMLElement, private onChange: (v: Record<Key, number>) => void) {
    const saved = load<Partial<Record<Key, number>>>('tuning', {});
    for (const s of SLIDERS) {
      const v = saved[s.k];
      if (typeof v === 'number' && Number.isFinite(v)) this.values[s.k] = v;
      const row = document.createElement('label');
      row.className = 'row';
      row.innerHTML = `<span>${s.name}</span><output></output><input type="range" min="0" max="100" step="1" id="s-${s.k}"><small><span>${s.lo}</span><span>${s.hi}</span></small>`;
      const input = row.querySelector('input')!, out = row.querySelector('output')!;
      input.addEventListener('input', () => {
        this.values[s.k] = s.min + (s.max - s.min) * (+input.value / 100);
        this.show(s); this.commit();
      });
      this.rows.set(s.k, { input, out });
      root.append(row);
      this.show(s);
    }
    onChange(this.values);
  }
  private pct(s: Slider, v: number) { return Math.round(((v - s.min) / (s.max - s.min)) * 100); }
  private show(s: Slider) {
    const { input, out } = this.rows.get(s.k)!, p = this.pct(s, this.values[s.k]), d = this.pct(s, DEF[s.k]);
    input.value = String(p);
    out.textContent = p === d ? `${p}` : `${p}  (Standard ${d})`;
  }
  private commit() {
    const changed: Partial<Record<Key, number>> = {};
    for (const s of SLIDERS) if (this.pct(s, this.values[s.k]) !== this.pct(s, DEF[s.k])) changed[s.k] = +this.values[s.k].toPrecision(4);
    save('tuning', changed);
    this.onChange(this.values);
  }
  reset() { Object.assign(this.values, DEF); SLIDERS.forEach((s) => this.show(s)); this.commit(); }
  summary() {
    const c = SLIDERS.filter((s) => this.pct(s, this.values[s.k]) !== this.pct(s, DEF[s.k]));
    return c.length ? c.map((s) => `${s.name} ${this.pct(s, this.values[s.k])}`).join(', ') : 'alles auf Standard';
  }
}
