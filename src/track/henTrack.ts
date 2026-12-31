import type { PropDef, TrackDef } from './track';

const wall = (ss: number[], u: number): PropDef[] => ss.map((s) => ({ kind: 'bale', s, u, yaw: 0 }));

/** Strecke 1: vom Gipfel über den Hühnerhof ins Tal. */
export const henTrack: TrackDef = {
  id: 'hen',
  name: 'Hühnerhof-Hang',
  blurb: 'Sechs Kisten, ein Berg, sehr viele Hühner.',
  theme: 'farm',
  seed: 23,
  startHeight: 250,
  startS: 26,
  finishS: 1455,
  segments: [
    { len: 105, slope: 14, width: 16 },              // 0     Start
    { len: 60, turn: -48, slope: 15, width: 13 },    // 105
    { len: 70, turn: 82, slope: 15, width: 12 },     // 165
    { len: 70, slope: 14, width: 14 },               // 235   Ballen
    { len: 70, turn: -128, slope: 12, width: 13 },   // 305   Haarnadel rechts
    { len: 95, slope: 13, width: 14 },               // 375   Hühnerhof
    { len: 76, turn: 146, slope: 12, width: 13 },    // 470   Haarnadel links
    { len: 100, slope: 16, width: 12 },              // 546   Schanze
    { len: 60, turn: -72, slope: 14, width: 12 },    // 646
    { len: 80, slope: 16, waves: [0.34, 13], width: 12 }, // 706 Bodenwellen
    { len: 120, turn: 78, slope: 17, width: 13 },    // 786   schnelle Linkskurve
    { len: 60, slope: 14, width: 13 },               // 906   zweite Hühnerschar
    { len: 66, turn: -118, slope: 12, width: 13 },   // 966   Haarnadel rechts
    { len: 74, slope: 13, width: 12 },               // 1032
    { len: 66, turn: 122, slope: 12, width: 13 },    // 1106  Haarnadel links
    { len: 70, turn: -52, slope: 16, width: 12 },    // 1172
    { len: 70, slope: 19, width: 14 },               // 1242  Anlauf
    { len: 62, slope: 26, width: 15 },               // 1312  große Schanze ins Tal
    { len: 60, slope: 12, width: 15 },               // 1374
    { len: 130, slope: 3, width: 16 },               // 1434  Ziel
    { len: 40, slope: -12, width: 16 },
  ],
  cuts: [
    { from: 226, to: 462, u0: -3, u1: -3, width: 6, t0: 70, t1: 75 },
    { from: 893, to: 1100, u0: -3, u1: -3, width: 5.6, t0: 70, t1: 75 },
  ],
  flocks: [
    { s: 402, u: -1, n: 8, spread: 5 },
    { s: 436, u: 2, n: 7, spread: 5 },
    { s: 925, u: -2, n: 6, spread: 4 },
    { s: 1070, u: 1.5, n: 5, spread: 4 },
  ],
  barns: [{ s: 415, u: 21, yaw: 0.2 }],
  props: [
    { kind: 'roundBale', s: 218, u: -3.6 }, { kind: 'roundBale', s: 246, u: -4.2 }, { kind: 'roundBale', s: 268, u: -1.5 },
    ...wall([326, 332, 338, 344, 350, 356], 8.4),
    { kind: 'bale', s: 390, u: 5, yaw: 0.4 }, { kind: 'roundBale', s: 452, u: -4 },
    ...wall([494, 500, 506, 512, 518, 524], -8.4),
    { kind: 'ramp', s: 604, u: 1.8, w: 5, l: 6, h: 1.2 },
    { kind: 'cone', s: 676, u: -4.5 }, { kind: 'cone', s: 680, u: -4.5 }, { kind: 'cone', s: 684, u: -4.5 },
    { kind: 'roundBale', s: 806, u: -4.2 }, { kind: 'roundBale', s: 856, u: 4 },
    ...wall([986, 992, 998, 1004, 1010], 8.4),
    { kind: 'roundBale', s: 1052, u: -3.4 }, { kind: 'bale', s: 1080, u: 4.4, yaw: -0.4 },
    ...wall([1126, 1132, 1138, 1144, 1150], -8.4),
    { kind: 'ramp', s: 1310, u: 0, w: 9, l: 8, h: 1.6 },
    // Hindernisse auf den Abkürzungen
    { kind: 'roundBale', cut: 0, s: 58, u: 1.7 }, { kind: 'bale', cut: 0, s: 88, u: -1.6, yaw: 0.2 },
    { kind: 'ramp', cut: 1, s: 62, u: 0, w: 4.4, l: 5, h: 0.9 }, { kind: 'cone', cut: 1, s: 34, u: 1.8 }, { kind: 'cone', cut: 1, s: 38, u: -1.8 },
  ],
};
