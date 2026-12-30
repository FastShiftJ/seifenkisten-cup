/** Alle Stellschrauben des Fahrgefühls an einem Ort (Einheiten: m, s, m/s²). */
export interface Tuning {
  /** Schwerkraft: höher = schwerer, satter, kürzere Sprünge */
  gravity: number;
  /** Zusätzlicher Schub bergab (Anteil der Hangkraft) */
  slopeBoost: number;
  /** Luftwiderstand: bestimmt die Endgeschwindigkeit */
  drag: number;
  /** maximale Querbeschleunigung beim Lenken = wie eng Kurven gehen */
  steerG: number;
  /** wie schnell die Lenkung anspricht (1/s) */
  steerResponse: number;
  /** wie fest die Reifen seitlich kleben (1/s) */
  grip: number;
  /** Kurvenstärke im Drift */
  driftTurn: number;
  /** Driftwinkel in Grad */
  driftAngle: number;
  /** Schub nach gelungenem Drift */
  boost: number;
  brake: number;
  /** Federweg-Einsinken im Stand (m): größer = weicher */
  springSag: number;
  /** Dämpfung 0..1: kleiner = wackeliger */
  springDamp: number;
  /** sichtbares Wackeln der Kiste */
  wobble: number;
}

export const DEFAULT_TUNING: Readonly<Tuning> = {
  gravity: 16,
  slopeBoost: 0.7,
  drag: 0.0066,
  steerG: 19,
  steerResponse: 9,
  grip: 13,
  driftTurn: 19,
  driftAngle: 27,
  boost: 9,
  brake: 15,
  springSag: 0.1,
  springDamp: 0.42,
  wobble: 1,
};
