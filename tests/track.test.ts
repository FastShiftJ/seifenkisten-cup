import { describe, expect, it } from 'vitest';
import { Track } from '../src/track/track';
import { testTrack } from '../src/track/testTrack';

const t0 = performance.now();
const track = new Track(testTrack);
console.log('Aufbau ms', Math.round(performance.now() - t0), 'Raster', track.nx, 'x', track.nz, 'Länge', track.length);

describe('Teststrecke', () => {
  it('kommt sich selbst nicht zu nahe', () => {
    let min = Infinity, at = [0, 0];
    const p = track.samples;
    for (let i = 0; i < p.length; i += 3) for (let j = i + 90; j < p.length; j += 3) {
      const d = Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z);
      if (d < min) { min = d; at = [i, j]; }
    }
    console.log('kleinster Abstand', min.toFixed(1), at);
    expect(min).toBeGreaterThan(40);
  });
  it('Straße liegt auf der Mittellinie', () => {
    for (const p of track.samples) expect(Math.abs(track.heightAt(p.x, p.z) - p.y)).toBeLessThan(0.12);
  });
  it('locate findet s und u wieder', () => {
    for (let s = 20; s < 1100; s += 17) {
      const q = track.pos(s, 4);
      const w = track.locate(q.x, q.z, s);
      expect(Math.abs(w.s - s)).toBeLessThan(0.6);
      expect(Math.abs(w.u - 4)).toBeLessThan(0.15);
    }
  });
});
