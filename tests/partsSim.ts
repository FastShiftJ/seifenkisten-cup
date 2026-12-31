import { expect } from 'vitest';
import { PARTS, START_BUILD, applyStats, statsOf, type Build } from '../src/game/parts';
import { autopilot } from '../src/physics/autopilot';
import { DEFAULT_TUNING } from '../src/physics/tuning';
import { Race } from '../src/race/race';
import { Track, type TrackDef } from '../src/track/track';

/** Allein den Berg hinunter; Extras zündet der Testfahrer auf den Geraden. */
function run(track: Track, b: Build) {
  const st = statsOf(b), race = new Race(track, applyStats(DEFAULT_TUNING, st, { ...DEFAULT_TUNING }), false), k = race.player.kart;
  k.setMass(st.kg); k.offroad = st.offroad; k.extra = st.extra;
  for (let i = 0; i < 40; i++) race.step({ steer: 0, brake: false, drift: false });
  race.go();
  let respawns = 0, top = 0;
  while (race.player.time === null && race.time < 150) {
    const i = autopilot(k, track), w = k.where, c = Math.abs(track.at(w.s + 14).curv) + Math.abs(track.at(w.s + 30).curv);
    race.step({ ...i, extra: c < 0.012 && k.speed > 8 && (k.extra === 'sail' || Math.floor(race.time * 2) % 2 === 0) });
    top = Math.max(top, k.speed);
    for (const e of k.events) if (e.type === 'respawn') respawns++;
    k.events.length = 0;
  }
  race.dispose();
  return { time: race.player.time ?? 999, respawns, top };
}

/** Jedes Teil einzeln und zwei volle Ausbauten gegen die Startkiste. */
export function compareParts(def: TrackDef) {
  const track = new Track(def), base = run(track, START_BUILD);
  const log = (t: string) => process.stdout.write(`${def.id.padEnd(7)}${t}\n`);
  log(`Startkiste ${base.time.toFixed(1)} s, Spitze ${(base.top * 3.6).toFixed(0)} km/h`);
  const builds: [string, Build][] = PARTS.filter((p) => p.price).map((p) => [p.name, { ...START_BUILD, [p.slot]: p.id }]);
  builds.push(['Vollausbau', { frame: 'wanne', wheels: 'race', steer: 'kart', extra: 'foam' }], ['Kurvenkiste', { frame: 'sofa', wheels: 'fat', steer: 'kart', extra: 'sail' }]);
  for (const [name, b] of builds) {
    const r = run(track, b), d = r.time - base.time;
    log(`${name.padEnd(14)} ${(d > 0 ? '+' : '') + d.toFixed(1)} s, Spitze ${(r.top * 3.6).toFixed(0)} km/h, Respawns ${r.respawns}`);
    expect(r.time, name).toBeLessThan(150);
    expect(r.respawns, `${name} Respawns`).toBeLessThan(3);
    expect(Math.abs(d), `${name} ohne Wirkung`).toBeGreaterThan(0.01);
  }
}
