import { describe, expect, it } from 'vitest';
import { Track } from '../src/track/track';
import { testTrack } from '../src/track/testTrack';
import { henTrack } from '../src/track/henTrack';
import { writeFileSync } from 'node:fs';

const TRACKS = [testTrack, henTrack].map((d) => new Track(d));

if (process.env.MAP) {
  const t = TRACKS[1];
  writeFileSync(process.env.MAP, JSON.stringify({ nx: t.nx, nz: t.nz, h: [...t.heights], c: [...t.cutEdge], m: [...t.latU].map((u, i) => Math.abs(u) - t.halfW[i]),
    l: Array.from({ length: Math.floor(t.length / 50) }, (_, i) => { const p = t.at(i * 50); return [i * 50, (p.x - t.x0) / 1.5, (p.z - t.z0) / 1.5]; }) }));
}

describe.each(TRACKS.map((t) => [t.def.name, t] as const))('%s', (_n, track) => {
  it('kommt sich selbst nicht zu nahe', () => {
    let min = Infinity, at = [0, 0];
    const p = track.samples;
    for (let i = 0; i < p.length; i += 3) for (let j = i + 90; j < p.length; j += 3) {
      const d = Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z);
      if (d < min) { min = d; at = [i, j]; }
    }
    expect(min, `bei ${at}`).toBeGreaterThan(40);
  });
  it('Straße liegt auf der Mittellinie', () => {
    for (const p of track.samples) expect(Math.abs(track.heightAt(p.x, p.z) - p.y)).toBeLessThan(0.12);
  });
  it('locate findet s und u wieder', () => {
    for (let s = 20; s < track.length - 30; s += 17) {
      const q = track.pos(s, 4);
      const w = track.locate(q.x, q.z, s);
      expect(Math.abs(w.s - s)).toBeLessThan(0.6);
      expect(Math.abs(w.u - 4)).toBeLessThan(0.15);
    }
  });
  it('Abkürzungen sind kürzer und befahrbar', () => {
    track.cuts.forEach((c, k) => {
      const main = c.def.to - c.def.from, drop = (c.samples[0].y - c.samples[c.length].y) / c.length;
      process.stdout.write(`  Abkürzung ${k}: ${c.length} m statt ${main} m, Gefälle ${(drop * 100).toFixed(0)} %, engster Radius ${(1 / Math.max(...c.samples.map((p) => Math.abs(p.curv)))).toFixed(0)} m\n`);
      expect(c.length).toBeLessThan(main * 0.8);
      expect(drop).toBeLessThan(0.45);
      for (const p of c.samples.slice(25, -25)) {
        const w = track.locate(p.x, p.z, p.s);
        if (w.branch === k) expect(Math.abs(track.heightAt(p.x, p.z) - p.y)).toBeLessThan(0.6);
      }
    });
  });
});
