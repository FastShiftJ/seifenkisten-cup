import type { ExtraKind } from '../physics/kart';

/** Die fünf Gegner. Zahlen steuern das Fahren, Sprüche und Aussehen den Charakter. */
export type FrameKind = 'kiste' | 'wanne' | 'sofa';
export type WheelKind = 'pram' | 'wood' | 'fat' | 'race';
export type SteerKind = 'rope' | 'bike' | 'kart';
export type HeadKind = 'helm' | 'dutt' | 'hoerner' | 'professor' | 'zoepfe' | 'schlafmuetze';

export interface Look {
  frame: FrameKind; wheels: WheelKind; steer: SteerKind; extra: ExtraKind; head: HeadKind;
  main: number; accent: number; suit: number; number: string;
}

export interface Persona {
  name: string;
  look: Look;
  /** Grundtempo, 1 = wie der Spieler */
  pace: number;
  /** wie nah am Limit in Kurven gefahren wird */
  nerve: number;
  /** 0..1: wie oft gedriftet wird */
  drift: number;
  /** 0..1: Wahrscheinlichkeit, eine Abkürzung zu nehmen */
  cut: number;
  /** rempelt aktiv, wenn jemand neben ihm fährt (0..1) */
  bully: number;
  /** Schlangenlinien (m) */
  weave: number;
  /** Fahrfehler pro Minute */
  slips: number;
  /** seitliche Lieblingslinie, -1..1 */
  lane: number;
  /** Tempo je nach Rennfortschritt 0..1 */
  mood?: (t: number) => number;
  says: { start: string[]; pass: string[]; passed: string[]; crash: string[]; hit: string[] };
}

export const PLAYER_LOOK: Look = { frame: 'kiste', wheels: 'pram', steer: 'rope', extra: 'none', head: 'helm', main: 0xff8a1f, accent: 0xfff1d6, suit: 0x2f8fe0, number: '7' };

export const PERSONAS: Persona[] = [
  {
    name: 'Oma Rasant',
    look: { frame: 'sofa', wheels: 'race', steer: 'bike', extra: 'none', head: 'dutt', main: 0xd94f7a, accent: 0xffd9e4, suit: 0x8a5fc7, number: '88' },
    pace: 0.985, nerve: 1.04, drift: 0.35, cut: 0.15, bully: 0, weave: 0.1, slips: 0.4, lane: 0.1,
    says: {
      start: ['Platz da, Kinder!'], pass: ['Schönen Gruß!', 'Nicht trödeln!'], passed: ['Na warte!', 'Frechheit!'],
      crash: ['Mein Rücken!', 'Ach herrje!'], hit: ['Benimm dich!'],
    },
  },
  {
    name: 'Ritchie Rempler',
    look: { frame: 'kiste', wheels: 'fat', steer: 'kart', extra: 'none', head: 'hoerner', main: 0xe8412f, accent: 0x40312e, suit: 0x40312e, number: '13' },
    pace: 0.975, nerve: 0.98, drift: 0.4, cut: 0.25, bully: 1, weave: 0.2, slips: 1, lane: -0.2,
    says: {
      start: ['Aus dem Weg!'], pass: ['Tschüssi!', 'Schwächling!'], passed: ['Dich krieg ich!'],
      crash: ['Aua!', 'Wer war das?!'], hit: ['Haha, RUMMS!', 'Hoppla. Ups.'],
    },
  },
  {
    name: 'Prof. Schraubnix',
    look: { frame: 'wanne', wheels: 'wood', steer: 'bike', extra: 'foam', head: 'professor', main: 0xf4f7fa, accent: 0x25b8a5, suit: 0xf0f0ea, number: 'π' },
    pace: 0.965, nerve: 0.99, drift: 0.65, cut: 1, bully: 0, weave: 0.15, slips: 2, lane: 0.3,
    says: {
      start: ['Alles berechnet!'], pass: ['Reine Physik!', 'Heureka!'], passed: ['Unlogisch!', 'Messfehler!'],
      crash: ['Falsch gerechnet!', 'Hm. Komma?'], hit: ['Impulserhaltung!'],
    },
  },
  {
    name: 'Zappel-Zoe',
    look: { frame: 'wanne', wheels: 'pram', steer: 'rope', extra: 'sail', head: 'zoepfe', main: 0x25b8a5, accent: 0xffd23c, suit: 0xffd23c, number: '3' },
    pace: 0.945, nerve: 1.0, drift: 1, cut: 0.5, bully: 0.15, weave: 1.0, slips: 1.6, lane: -0.4,
    says: {
      start: ['Los los los!'], pass: ['Wiiiiii!', 'Bin schon weg!'], passed: ['Hey! Hey! Hey!'],
      crash: ['Ups! Egal!', 'Nochmal!'], hit: ['Fang mich!'],
    },
  },
  {
    name: 'Schlafmütze Sigi',
    look: { frame: 'sofa', wheels: 'pram', steer: 'rope', extra: 'none', head: 'schlafmuetze', main: 0x4d6fd0, accent: 0xcfe0ff, suit: 0x9fc4f0, number: 'Zz' },
    pace: 0.975, nerve: 0.97, drift: 0.25, cut: 0.1, bully: 0, weave: 0.45, slips: 0.7, lane: 0,
    // verschläft den Anfang und wacht im letzten Drittel auf
    mood: (t) => (t < 0.55 ? 0.94 : t < 0.65 ? 1 : 1.07),
    says: {
      start: ['Chrrr … püüüh …'], pass: ['Gäääähn.', 'Guten Morgen!'], passed: ['Nur fünf Minuten …'],
      crash: ['Bin wach!', 'Wer? Was?'], hit: ['Psst! Ich schlafe.'],
    },
  },
];
