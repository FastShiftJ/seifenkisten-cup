import type { TrackDef } from './track';

/**
 * Teststrecke: jeder Abschnitt prüft genau eine Sache am Fahrgefühl.
 */
export const testTrack: TrackDef = {
  id: 'test',
  name: 'Teststrecke',
  blurb: 'Zum Üben: Slalom, Driftkurven, zwei Schanzen.',
  seed: 7,
  startHeight: 170,
  startS: 14,
  finishS: 1085,
  segments: [
    { len: 80, slope: 15, width: 13 },                       // 0    Anrollen
    { len: 55, turn: 42, slope: 15 },                        // 80   sanftes S
    { len: 75, turn: -72, slope: 15 },                       // 135
    { len: 30, turn: 20, slope: 14 },                        // 210
    { len: 90, slope: 14, width: 14 },                       // 240  Heuballen-Slalom
    { len: 62, turn: 125, slope: 13, width: 13 },            // 330  Driftkurve links
    { len: 100, slope: 16, width: 12 },                      // 392  Schanze 1
    { len: 66, turn: -140, slope: 13, width: 13 },           // 492  Driftkurve rechts
    { len: 90, slope: 13, waves: [0.36, 13] },               // 558  Bodenwellen
    { len: 32, turn: 45, slope: 14 },                        // 648  Schikane
    { len: 40, turn: -70, slope: 14 },                       // 680
    { len: 36, turn: 50, slope: 14 },                        // 720
    { len: 130, turn: 62, slope: 17, width: 13 },            // 756  schnelle lange Kurve
    { len: 60, slope: 20, width: 14 },                       // 886  Anlauf
    { len: 60, slope: 26, width: 15 },                       // 946  große Schanze ins Steile
    { len: 60, slope: 12, width: 14 },                       // 1006 Landung
    { len: 90, slope: 4, width: 14 },                        // 1066 Ziel + Auslauf
    { len: 40, slope: -10, width: 14 },
  ],
  props: [
    { kind: 'roundBale', s: 262, u: 3.4 },
    { kind: 'roundBale', s: 283, u: -2.8 },
    { kind: 'roundBale', s: 304, u: 2.6 },
    { kind: 'bale', s: 262, u: -5.6, yaw: 0.3 },
    { kind: 'bale', s: 283, u: 5.4, yaw: -0.2 },
    { kind: 'bale', s: 304, u: -5.2, yaw: 0.5 },
    // Reifenstapel-Ersatz: Ballen außen in den Driftkurven
    ...[352, 358, 364, 370, 376].map((s) => ({ kind: 'bale' as const, s, u: -8.2, yaw: 0 })),
    { kind: 'ramp', s: 434, u: 0, w: 5.5, l: 6, h: 1.25 },
    ...[516, 522, 528, 534, 540].map((s) => ({ kind: 'bale' as const, s, u: 8.2, yaw: 0 })),
    { kind: 'cone', s: 664, u: -4.6 }, { kind: 'cone', s: 668, u: -4.6 }, { kind: 'cone', s: 672, u: -4.6 },
    { kind: 'cone', s: 700, u: 4.6 }, { kind: 'cone', s: 704, u: 4.6 }, { kind: 'cone', s: 708, u: 4.6 },
    { kind: 'ramp', s: 942, u: 0, w: 9, l: 8, h: 1.7 },
    // Pyramide zum Umfahren (oder auch nicht) im Auslauf
    { kind: 'roundBale', s: 1112, u: -3 }, { kind: 'roundBale', s: 1112, u: 0 }, { kind: 'roundBale', s: 1112, u: 3 },
  ],
};
