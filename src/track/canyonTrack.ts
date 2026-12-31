import type { PropDef, TrackDef } from './track';

const wall = (ss: number[], u: number): PropDef[] => ss.map((s) => ({ kind: 'bale', s, u, yaw: 0 }));

/** Strecke 2: schnell, breit, mit Geländestufen und Treibsand. */
export const canyonTrack: TrackDef = {
  id: 'canyon',
  name: 'Klapper-Canyon',
  blurb: 'Schnell und staubig: Stufen, Treibsand, ein weiter Sprung.',
  theme: 'canyon',
  level: 1.01,
  seed: 41,
  startHeight: 300,
  startS: 26,
  finishS: 1520,
  segments: [
    { len: 100, slope: 15, width: 16 },              // 0
    { len: 90, turn: 58, slope: 16, width: 14 },     // 100
    { len: 50, slope: 15, width: 14 },               // 190
    { len: 26, slope: 40, width: 14 },               // 240  Stufe 1
    { len: 60, slope: 10, width: 14 },               // 266
    { len: 110, turn: -112, slope: 14, width: 14 },  // 326  weite Rechts
    { len: 70, slope: 17, width: 13 },               // 436  Treibsand
    { len: 66, turn: 118, slope: 12, width: 14 },    // 506  Kehre links
    { len: 80, slope: 15, width: 13 },               // 572  Schanze
    { len: 130, turn: -96, slope: 17, width: 14 },   // 652  schnelle Rechts
    { len: 24, slope: 42, width: 14 },               // 782  Stufe 2
    { len: 70, slope: 9, width: 14 },                // 806
    { len: 74, turn: 126, slope: 12, width: 14 },    // 876  Kehre links
    { len: 90, slope: 16, waves: [0.34, 13], width: 13 }, // 950 Bodenwellen
    { len: 74, turn: -118, slope: 12, width: 14 },   // 1040 Kehre rechts
    { len: 60, slope: 15, width: 13 },               // 1114
    { len: 60, turn: 52, slope: 15, width: 13 },     // 1174
    { len: 60, turn: -40, slope: 16, width: 13 },    // 1234
    { len: 80, slope: 19, width: 15 },               // 1294 Anlauf
    { len: 76, slope: 27, width: 16 },               // 1374 Canyon-Sprung
    { len: 50, slope: 10, width: 16 },               // 1450
    { len: 130, slope: 3, width: 16 },               // 1500 Ziel
    { len: 40, slope: -12, width: 16 },
  ],
  cuts: [{ from: 822, to: 1034, u0: 3, u1: 3, width: 5.8, t0: 70, t1: 80 }],
  flocks: [{ s: 478, u: 1, n: 5, spread: 4 }, { s: 1140, u: 0, n: 7, spread: 5 }],
  barns: [{ s: 610, u: 20, yaw: -0.2 }],
  patches: [
    { kind: 'sand', s: 215, u: -3, len: 22, w: 5 }, { kind: 'sand', s: 456, u: 2.6, len: 26, w: 6 }, { kind: 'sand', s: 480, u: -3.4, len: 18, w: 5 },
    { kind: 'sand', s: 850, u: -2.8, len: 24, w: 6 }, { kind: 'sand', s: 1210, u: 2.8, len: 24, w: 5.5 }, { kind: 'sand', s: 1335, u: -3.6, len: 26, w: 6 },
  ],
  props: [
    { kind: 'roundBale', s: 160, u: 3.4 }, { kind: 'cone', s: 300, u: 0 }, { kind: 'cone', s: 304, u: 1.2 }, { kind: 'cone', s: 304, u: -1.2 },
    ...wall([356, 364, 372, 380, 388, 396], 9), ...wall([526, 532, 538, 544, 550], -8.8),
    { kind: 'ramp', s: 620, u: -2, w: 5, l: 6, h: 1.25 },
    { kind: 'roundBale', s: 700, u: 3.8 }, { kind: 'roundBale', s: 742, u: -3.8 },
    ...wall([898, 905, 912, 919, 926], -8.8), ...wall([1062, 1069, 1076, 1083, 1090], 8.8),
    { kind: 'bale', s: 1128, u: 4, yaw: 0.4 }, { kind: 'ramp', s: 1370, u: 0, w: 10, l: 8, h: 1.7 },
    { kind: 'roundBale', cut: 0, s: 45, u: -1.6 }, { kind: 'roundBale', cut: 0, s: 78, u: 1.6 },
  ],
};
