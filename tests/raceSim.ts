import { expect } from 'vitest';
import { henTrack } from '../src/track/henTrack';
import { Track } from '../src/track/track';
import { DT } from '../src/physics/world';
import { DEFAULT_TUNING } from '../src/physics/tuning';
import { autopilot } from '../src/physics/autopilot';
import { Race } from '../src/race/race';

const track = new Track(henTrack);
const log = (...a: unknown[]) => process.stdout.write(a.join(' ') + '\n');

function simulate(race: Race, playerDrift: boolean) {
  race.reset();
  const stat = new Map(race.racers.map((r) => [r.name, { crash: 0, respawn: 0, cut: 0, draft: 0, drift: 0, off: 0 }]));
  let hens = 0;
  race.chickens.onHit = () => hens++;
  for (let i = 0; i < 60; i++) race.step({ steer: 0, brake: false, drift: false });
  race.go();
  let changes = 0;
  while (!race.allDone && race.time < 160) {
    race.step(autopilot(race.player.kart, track, { drift: playerDrift, line: 0 }));
    for (const r of race.racers) {
      const s = stat.get(r.name)!, k = r.kart;
      for (const e of k.events) { if (e.type === 'crash' && e.force > 3.4) s.crash++; if (e.type === 'respawn') s.respawn++; if (e.type === 'boost') s.drift++; }
      k.events = [];
      if (r.time === null) { if (k.where.branch >= 0) s.cut += DT; if (k.draft > 0.4) s.draft += DT; if (!k.where.onRoad) s.off += DT; }
      if (!Number.isFinite(k.pos.x)) throw new Error('NaN');
    }
    changes += race.events.filter((e) => e.type === 'pass').length; race.events = [];
  }
  return { stat, hens, changes };
}

/** n komplette Rennen fahren und prüfen, dass alle ankommen. */
export function runRaces(name: string, first: number, count: number) {
  const race = new Race(track, { ...DEFAULT_TUNING }, true);
  for (let i = 0; i < first; i++) race.reset(); // andere Zufallsfolge je Datei
  for (let n = first; n < first + count; n++) {
    const { stat, hens, changes } = simulate(race, n % 2 === 0);
    log(`${name} ${n + 1}: Überholungen ${changes}, Hühner ${hens}`);
    for (const r of race.order) {
      const s = stat.get(r.name)!;
      log(`  ${r.place}. ${r.name.padEnd(17)} ${r.time?.toFixed(1) ?? '---'}s  crash ${s.crash} respawn ${s.respawn} abk ${s.cut.toFixed(1)}s windsch ${s.draft.toFixed(1)}s boosts ${s.drift} wiese ${s.off.toFixed(1)}s`);
    }
    expect(race.allDone).toBe(true);
    expect([...stat.values()].reduce((a, s) => a + s.respawn, 0)).toBeLessThanOrEqual(3);
  }
}
