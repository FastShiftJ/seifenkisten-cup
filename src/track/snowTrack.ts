import type { PropDef, TrackDef } from './track';

const wall = (ss: number[], u: number): PropDef[] => ss.map((s) => ({ kind: 'bale', s, u, yaw: 0 }));

/** Strecke 3: Kehren im Schnee, Glatteis, zwei Abkürzungen. */
export const snowTrack: TrackDef = {
  id: 'snow',
  name: 'Gipfel-Gaudi',
  blurb: 'Kehre um Kehre durch den Schnee. Vorsicht, Glatteis!',
  theme: 'snow',
  level: 1.02,
  grip: 0.9,
  seed: 63,
  startHeight: 330,
  startS: 26,
  finishS: 1600,
  segments: [
    { len: 95, slope: 14, width: 16 },               // 0
    { len: 66, turn: -84, slope: 13, width: 13 },    // 95
    { len: 60, slope: 14, width: 12 },               // 161
    { len: 80, turn: 148, slope: 11, width: 14 },    // 221  Kehre links
    { len: 90, slope: 14, width: 12 },               // 301  Eis
    { len: 80, turn: -150, slope: 11, width: 14 },   // 391  Kehre rechts
    { len: 80, slope: 15, width: 12 },               // 471  Schanze
    { len: 70, turn: 96, slope: 13, width: 13 },     // 551
    { len: 110, slope: 17, waves: [0.3, 14], width: 13 }, // 621 Buckelpiste
    { len: 70, turn: -76, slope: 14, width: 13 },    // 731
    { len: 60, slope: 14, width: 13 },               // 801
    { len: 80, turn: 140, slope: 11, width: 14 },    // 861  Kehre links
    { len: 100, slope: 15, width: 12 },              // 941  Eis + Hühner
    { len: 78, turn: -138, slope: 11, width: 14 },   // 1041 Kehre rechts
    { len: 70, slope: 15, width: 13 },               // 1119
    { len: 120, turn: 84, slope: 17, width: 14 },    // 1189 schnelle Links
    { len: 50, turn: -24, slope: 16, width: 13 },    // 1309
    { len: 70, slope: 20, width: 15 },               // 1359
    { len: 80, slope: 28, width: 16 },               // 1429 Skisprung
    { len: 60, slope: 11, width: 16 },               // 1509
    { len: 150, slope: 3, width: 16 },               // 1569 Ziel
    { len: 40, slope: -12, width: 16 },
  ],
  cuts: [
    { from: 338, to: 520, u0: -3, u1: -3, width: 5.6, t0: 60, t1: 60 },
    { from: 978, to: 1165, u0: -3, u1: -3, width: 5.6, t0: 60, t1: 60 },
  ],
  flocks: [{ s: 760, u: 0, n: 6, spread: 5 }, { s: 1140, u: -1, n: 6, spread: 4 }],
  barns: [{ s: 830, u: -20, yaw: 0.1 }],
  patches: [
    { kind: 'ice', s: 190, u: 1.5, len: 26, w: 6 }, { kind: 'ice', s: 366, u: 2.5, len: 28, w: 5 }, { kind: 'ice', s: 590, u: -2, len: 24, w: 6 },
    { kind: 'ice', s: 822, u: 2, len: 30, w: 6 }, { kind: 'ice', s: 1010, u: 1.8, len: 26, w: 6 }, { kind: 'ice', s: 1250, u: -2.4, len: 34, w: 6 }, { kind: 'ice', s: 1345, u: 2.6, len: 24, w: 6 },
  ],
  props: [
    { kind: 'roundBale', s: 176, u: -3 }, ...wall([243, 250, 257, 264, 271, 278], -8.8),
    { kind: 'bale', s: 326, u: 4, yaw: 0.3 }, ...wall([413, 420, 427, 434, 441, 448], 8.8),
    { kind: 'ramp', s: 540, u: 1.6, w: 5, l: 6, h: 1.2 },
    { kind: 'roundBale', s: 650, u: -3.4 }, { kind: 'roundBale', s: 690, u: 3.4 },
    ...wall([883, 890, 897, 904, 911, 918], -8.8), { kind: 'cone', s: 962, u: 3.6 }, { kind: 'cone', s: 967, u: 3.6 },
    ...wall([1063, 1070, 1077, 1084, 1091], 8.8), { kind: 'roundBale', s: 1222, u: 4 },
    { kind: 'ramp', s: 1428, u: 0, w: 10, l: 8, h: 1.7 },
    { kind: 'cone', cut: 0, s: 40, u: 1.6 }, { kind: 'bale', cut: 0, s: 70, u: -1.6, yaw: 0.2 },
    { kind: 'ramp', cut: 1, s: 50, u: 0, w: 4.4, l: 5, h: 0.9 },
  ],
};
