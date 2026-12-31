import type { SaveGame } from '../game/save';
import { PARTS, SLOTS, statsOf, type Part, type Slot } from '../game/parts';
import { themeOf } from '../render/themes';
import type { TrackDef } from '../track/track';

const $ = (id: string) => document.getElementById(id)!;
const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
/** Element mit Klasse, Text und Kindern */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}

/** Streckenverlauf von oben, direkt aus den Abschnitten gerechnet. */
function miniMap(def: TrackDef) {
  const pts: [number, number][] = [[0, 0]];
  let x = 0, y = 0, a = 0;
  for (const s of def.segments) {
    const n = Math.max(1, Math.round(s.len / 12)), t = ((s.turn ?? 0) * Math.PI) / 180;
    for (let i = 0; i < n; i++) { a += t / n; x -= Math.sin(a) * (s.len / n); y += Math.cos(a) * (s.len / n); pts.push([x, y]); }
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, H = Math.max(...ys) - y0;
  // liegend zeichnen, wenn die Strecke länger als breit ist
  const k = Math.min(180 / H, 84 / Math.max(w, 1)), T = themeOf(def.theme);
  const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${(110 + (py - y0 - H / 2) * k).toFixed(1)} ${(60 + (px - x0 - w / 2) * k).toFixed(1)}`).join('');
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="220" height="120" fill="${css(T.ground[0])}"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#2b1d1a" stroke-width="13"/><path d="${d}" stroke="${css(T.road[0])}" stroke-width="7"/></g></svg>`;
  return tpl.content.firstElementChild!;
}

export function trackCards(defs: TrackDef[], best: (d: TrackDef) => string, pick: (d: TrackDef) => void) {
  $('cards').replaceChildren(...defs.map((d) => {
    const b = h('button', '', miniMap(d), h('b', '', d.name), h('small', '', d.blurb ?? ''), h('em', '', best(d)));
    b.type = 'button'; b.dataset.track = d.id;
    b.addEventListener('click', () => pick(d));
    return b;
  }));
}

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Teile-Tafel der Werkstatt. */
export class GarageUi {
  private slot: Slot = 'frame';
  constructor(private save: SaveGame, private on: { change: (p: Part, bought: boolean) => void; nope: () => void; slot: (s: Slot) => void }) {
    $('slots').replaceChildren(...SLOTS.map((s) => {
      const b = h('button', '', s.name);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.slot = s.id;
      b.addEventListener('click', () => { this.slot = s.id; this.draw(); $('parts').scrollTop = 0; this.on.slot(s.id); });
      return b;
    }));
  }

  draw() {
    const { data } = this.save;
    document.querySelectorAll('.money').forEach((e) => { e.textContent = `${data.money} Taler`; });
    document.querySelectorAll<HTMLElement>('#slots button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.slot === this.slot)));
    $('parts').replaceChildren(...PARTS.filter((p) => p.slot === this.slot).map((p) => this.card(p)));
    const s = statsOf(data.build);
    const bar = (name: string, v: number, text: string) => { const i = h('i'); i.style.width = `${Math.round(Math.min(1, Math.max(0.04, v)) * 100)}%`; return [h('span', '', name), h('div', '', i), h('output', '', text)]; };
    $('stats').replaceChildren(
      ...bar('Gewicht', (s.kg - 120) / 150, `${s.kg} kg`),
      ...bar('Tempo', (s.tempo + 2) / 9, s.tempo ? signed(s.tempo) : '0'),
      ...bar('Grip', (s.grip + 4) / 12, s.grip ? signed(s.grip) : '0'),
    );
  }

  private card(p: Part) {
    const { save } = this, has = save.has(p), on = save.data.build[p.slot] === p.id;
    const fx = h('div', 'fx', h('span', '', `${p.kg} kg`));
    const chip = (t: string, good: boolean) => fx.append(h('span', good ? 'up' : 'down', t));
    if (p.tempo) chip(`Tempo ${signed(p.tempo)}`, p.tempo > 0);
    if (p.grip) chip(`Grip ${signed(p.grip)}`, p.grip > 0);
    if (p.response) chip(`Lenkung +${Math.round((p.response - 1) * 100)} %`, true);
    if (p.offroad) chip('Wiese kein Problem', true);
    let act: HTMLElement;
    if (on) act = h('span', 'fitted', 'Montiert');
    else {
      const b = h('button', has ? '' : 'buy', has ? 'Montieren' : `${p.price} Taler`);
      b.type = 'button'; b.dataset.part = p.id;
      if (!has && save.data.money < p.price) { b.disabled = true; b.title = 'Zu wenig Taler'; }
      b.addEventListener('click', () => {
        const ok = has ? save.fit(p) : save.buy(p);
        if (!ok) { this.on.nope(); return; }
        this.draw(); this.on.change(p, !has);
      });
      act = b;
    }
    return h('div', on ? 'part on' : 'part', h('div', '', h('b', '', p.name), h('p', '', p.text), fx), act);
  }
}
