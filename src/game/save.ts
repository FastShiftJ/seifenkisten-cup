import { load, save } from '../core/store';
import { PARTS, SLOTS, START_BUILD, partById, type Build, type Part } from './parts';

export interface CupState { race: number; points: Record<string, number> }
export interface Settings { sound: boolean; music: boolean; lite: boolean }
interface Data {
  money: number;
  owned: string[];
  build: Build;
  cup: CupState | null;
  cupsWon: number;
  settings: Settings;
}

const FREE = PARTS.filter((p) => p.price === 0).map((p) => p.id);
const fresh = (): Data => ({ money: 60, owned: [...FREE], build: { ...START_BUILD }, cup: null, cupsWon: 0, settings: { sound: true, music: true, lite: false } });

/** Preisgeld nach Platz im Einzelrennen/Cup-Lauf und für die Cup-Gesamtwertung. */
export const PRIZE = [120, 85, 60, 45, 30, 20];
export const CUP_PRIZE = [300, 180, 100, 0, 0, 0];
export const POINTS = [10, 7, 5, 3, 2, 1];
export const CUP_RACES = 3;

/** Spielstand in localStorage. Ungültige oder alte Daten werden repariert statt verworfen. */
export class SaveGame {
  data: Data;

  constructor() {
    const d = fresh(), s = load<Partial<Data> | null>('save', null);
    if (s && typeof s === 'object') {
      if (Number.isFinite(s.money)) d.money = Math.max(0, Math.round(s.money!));
      if (Array.isArray(s.owned)) d.owned = [...new Set([...FREE, ...s.owned.filter((x) => partById(x))])];
      for (const { id } of SLOTS) { const b = s.build?.[id]; if (b && partById(b)?.slot === id && d.owned.includes(b)) d.build[id] = b; }
      if (s.cup && Number.isInteger(s.cup.race) && s.cup.race >= 0 && s.cup.race < CUP_RACES && s.cup.points) d.cup = s.cup;
      if (Number.isFinite(s.cupsWon)) d.cupsWon = s.cupsWon!;
      Object.assign(d.settings, s.settings);
    }
    this.data = d;
    // Tab nach dem letzten Cup-Lauf geschlossen: Siegerehrung nachholen
    if (s?.cup?.race === CUP_RACES && s.cup.points && typeof s.cup.points === 'object') {
      const mine = s.cup.points.Du ?? 0;
      this.endCup(1 + Object.values(s.cup.points).filter((p) => p > mine).length);
    }
  }
  write() { save('save', this.data); }

  has(p: Part) { return this.data.owned.includes(p.id); }
  buy(p: Part) {
    if (this.has(p) || this.data.money < p.price) return false;
    this.data.money -= p.price;
    this.data.owned.push(p.id);
    this.data.build[p.slot] = p.id;
    this.write();
    return true;
  }
  fit(p: Part) {
    if (!this.has(p)) return false;
    this.data.build[p.slot] = p.id;
    this.write();
    return true;
  }
  earn(n: number) { this.data.money += n; this.write(); }

  // --- Cup
  startCup() { this.data.cup = { race: 0, points: {} }; this.write(); }
  /** Punkte eines Laufs gutschreiben; order = Namen in Zielreihenfolge. */
  scoreCup(order: string[]) {
    const c = this.data.cup;
    if (!c) return;
    order.forEach((n, i) => { c.points[n] = (c.points[n] ?? 0) + (POINTS[i] ?? 0); });
    c.race++;
  }
  /** Gesamtstand; bei Punktgleichheit zählt der letzte Lauf (order). */
  standings(order: string[]) {
    const p = this.data.cup?.points ?? {};
    return [...order].sort((a, b) => (p[b] ?? 0) - (p[a] ?? 0) || order.indexOf(a) - order.indexOf(b)).map((name) => ({ name, points: p[name] ?? 0 }));
  }
  endCup(place: number) {
    this.data.cup = null;
    if (place === 1) this.data.cupsWon++;
    this.earn(CUP_PRIZE[place - 1] ?? 0);
  }
}
