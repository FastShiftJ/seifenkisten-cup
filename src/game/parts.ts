import type { ExtraKind } from '../physics/kart';
import type { Tuning } from '../physics/tuning';
import type { FrameKind, Look, SteerKind, WheelKind } from '../race/personas';
import { PLAYER_LOOK } from '../race/personas';

export type Slot = 'frame' | 'wheels' | 'steer' | 'extra';

export interface Part {
  id: string;
  slot: Slot;
  name: string;
  text: string;
  price: number;
  /** Gewicht in kg, Tempo und Grip in Punkten */
  kg: number; tempo: number; grip: number;
  /** Lenkung spricht schneller an (Faktor) */
  response?: number;
  /** Anteil des Wiesen-Nachteils, der wegfällt */
  offroad?: number;
  /** Federung weicher (Faktor) */
  soft?: number;
}

export const SLOTS: { id: Slot; name: string }[] = [
  { id: 'frame', name: 'Rahmen' }, { id: 'wheels', name: 'Räder' }, { id: 'steer', name: 'Lenkung' }, { id: 'extra', name: 'Extra' },
];

export const PARTS: Part[] = [
  { id: 'kiste', slot: 'frame', name: 'Holzkiste', text: 'Ausgewogen. Riecht noch nach Äpfeln.', price: 0, kg: 40, tempo: 0, grip: 0 },
  { id: 'wanne', slot: 'frame', name: 'Badewanne', text: 'Schwer und schnell. Schiebt andere weg, will aber nicht um die Ecke.', price: 180, kg: 85, tempo: 3, grip: -1 },
  { id: 'sofa', slot: 'frame', name: 'Sofa', text: 'Weich gefedert und kurvengierig.', price: 220, kg: 58, tempo: 0, grip: 3, soft: 1.25 },

  { id: 'pram', slot: 'wheels', name: 'Kinderwagen', text: 'Vom Sperrmüll. Quietschen gratis.', price: 0, kg: 12, tempo: 0, grip: 0 },
  { id: 'wood', slot: 'wheels', name: 'Bollerwagen', text: 'Vollholz: rollt weit, rutscht gern.', price: 90, kg: 24, tempo: 2, grip: -1 },
  { id: 'fat', slot: 'wheels', name: 'Schubkarre', text: 'Dicke Gummis: viel Grip, auch auf der Wiese.', price: 150, kg: 30, tempo: -1, grip: 3, offroad: 0.55 },
  { id: 'race', slot: 'wheels', name: 'Rennrad', text: 'Dünn, leicht, schnell. Omas ganzer Stolz.', price: 280, kg: 8, tempo: 3, grip: 1 },

  { id: 'rope', slot: 'steer', name: 'Wäscheleine', text: 'Links ziehen, rechts ziehen, hoffen.', price: 0, kg: 3, tempo: 0, grip: 0 },
  { id: 'bike', slot: 'steer', name: 'Fahrradlenker', text: 'Lenkt schneller ein. Mit Klingel.', price: 110, kg: 8, tempo: 0, grip: 1, response: 1.2 },
  { id: 'kart', slot: 'steer', name: 'Kart-Lenkrad', text: 'Direkt wie ein Rennwagen.', price: 240, kg: 12, tempo: 1, grip: 2, response: 1.4 },

  { id: 'none', slot: 'extra', name: 'Kein Extra', text: 'Leicht und ehrlich.', price: 0, kg: 0, tempo: 0, grip: 0 },
  { id: 'sail', slot: 'extra', name: 'Segel', text: 'Knopf halten: Rückenwind schiebt, Sprünge werden Gleitflüge. Kurven werden weiter.', price: 140, kg: 10, tempo: 0, grip: -1 },
  { id: 'foam', slot: 'extra', name: 'Feuerlöscher', text: 'Drei kräftige Schübe pro Rennen, auf Knopfdruck.', price: 260, kg: 16, tempo: 0, grip: 0 },
];

export type Build = Record<Slot, string>;
export const START_BUILD: Build = { frame: 'kiste', wheels: 'pram', steer: 'rope', extra: 'none' };

export const partById = (id: string) => PARTS.find((p) => p.id === id);
export const partsOf = (b: Build) => SLOTS.map((s) => partById(b[s.id]) ?? partById(START_BUILD[s.id])!);

const DRIVER_KG = 115; // Fahrer, Achsen, Krimskrams

export interface Stats { kg: number; tempo: number; grip: number; response: number; offroad: number; soft: number; extra: ExtraKind }

export function statsOf(b: Build): Stats {
  const s: Stats = { kg: DRIVER_KG, tempo: 0, grip: 0, response: 1, offroad: 0, soft: 1, extra: b.extra as ExtraKind };
  for (const p of partsOf(b)) {
    s.kg += p.kg; s.tempo += p.tempo; s.grip += p.grip;
    s.response *= p.response ?? 1; s.soft *= p.soft ?? 1;
    s.offroad = Math.max(s.offroad, p.offroad ?? 0);
  }
  return s;
}

/**
 * Tempofaktor der Gegner: Sie holen etwa die Hälfte deines Ausbaus auf.
 * So bleiben neue Teile ein Vorteil, aber das Rennen wird nicht langweilig.
 */
export function rivalPace(s: Stats) {
  const seconds = Math.max(0, 0.4 * s.tempo + 0.25 * s.grip + (s.extra === 'none' ? 0 : 2.5));
  return 1 + (0.5 * seconds) / 64;
}

/** Rechnet Teile in Fahrverhalten um. base = Reglerwerte des Spielers. */
export function applyStats(base: Tuning, s: Stats, out: Tuning): Tuning {
  const m = 170 / s.kg;
  Object.assign(out, base);
  // schwer = am Berg schneller, dafür träger in Kurven
  out.drag = base.drag * (1 - 0.03 * s.tempo) * Math.pow(m, 0.3);
  const g = (1 + 0.035 * s.grip) * Math.pow(m, 0.12);
  out.steerG = base.steerG * g;
  out.driftTurn = base.driftTurn * g;
  out.grip = base.grip * g;
  out.steerResponse = base.steerResponse * s.response;
  out.springSag = base.springSag * s.soft;
  return out;
}

export function lookOf(b: Build): Look {
  return { ...PLAYER_LOOK, frame: b.frame as FrameKind, wheels: b.wheels as WheelKind, steer: b.steer as SteerKind, extra: b.extra as ExtraKind };
}
