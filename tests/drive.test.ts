import { beforeAll, describe, expect, it } from 'vitest';
import { Track } from '../src/track/track';
import { testTrack } from '../src/track/testTrack';
import { DT, PhysicsWorld, initPhysics } from '../src/physics/world';
import { Kart, type KartInput } from '../src/physics/kart';
import { DEFAULT_TUNING } from '../src/physics/tuning';
import { autopilot } from '../src/physics/autopilot';

beforeAll(initPhysics);
const track = new Track(testTrack);
const log = (...a: unknown[]) => process.stdout.write(a.join(' ') + '\n');

function setup(props = true) {
  const tr = props ? track : Object.assign(Object.create(Track.prototype), track, { def: { ...testTrack, props: [] } }) as Track;
  const pw = new PhysicsWorld(tr, DEFAULT_TUNING.gravity);
  const kart = new Kart(pw.world, tr, { ...DEFAULT_TUNING });
  const step = (i: KartInput) => { kart.preStep(i); pw.world.step(); kart.postStep(); };
  return { pw, kart, step };
}
const idle: KartInput = { steer: 0, brake: false, drift: false };

function run(name: string, drift: boolean, line = 0, props = true) {
  const { kart, step } = setup(props);
  for (let i = 0; i < 60; i++) step(idle);
  const restY = kart.pos.y - track.heightAt(kart.pos.x, kart.pos.z);
  kart.frozen = false;
  let t = 0, vmax = 0, maxU = 0, minUp = 1, off = 0;
  const jumps: string[] = [], ev: Record<string, number> = {}, splits: string[] = [];
  let next = 100;
  while (kart.where.s < testTrack.finishS && t < 200) {
    step(autopilot(kart, track, { drift, line }));
    t += DT;
    vmax = Math.max(vmax, kart.speed);
    minUp = Math.min(minUp, kart.up.y);
    if (Math.abs(kart.where.u) > maxU) maxU = Math.abs(kart.where.u);
    if (!kart.where.onRoad) off += DT;
    if (kart.where.s > next) { splits.push(`${next}:${(kart.speed * 3.6).toFixed(0)}`); next += 100; }
    for (const e of kart.events) {
      ev[e.type] = (ev[e.type] ?? 0) + 1;
      if (e.type === 'land') jumps.push(`s${kart.where.s.toFixed(0)}/${e.air.toFixed(2)}s/${e.force.toFixed(1)}`);
      if (e.type === 'crash') jumps.push(`CRASH s${kart.where.s.toFixed(0)} ${e.force.toFixed(1)}`);
    }
    kart.events = [];
    if (!Number.isFinite(kart.pos.x)) throw new Error('NaN');
  }
  log(`[${name}] ${t.toFixed(1)}s vmax ${(vmax * 3.6).toFixed(0)}km/h schnitt ${((testTrack.finishS - 14) / t * 3.6).toFixed(0)} maxU ${maxU.toFixed(1)} offroad ${off.toFixed(1)}s minUp ${minUp.toFixed(2)} ruhe ${restY.toFixed(2)}`);
  log('   km/h', splits.join(' '), '\n   ', JSON.stringify(ev), jumps.join(' | '));
  return { t, vmax, ev, minUp, off };
}

describe('Fahrphysik', () => {
  it('steht vor dem Start ruhig', () => {
    const { kart, step } = setup();
    for (let i = 0; i < 90; i++) step(idle);
    const p = kart.pos.clone();
    for (let i = 0; i < 120; i++) step(idle);
    expect(kart.pos.distanceTo(p)).toBeLessThan(0.05);
    expect(kart.wheels.every((w) => w.grounded)).toBe(true);
  });
  it('kommt ohne Drift ins Ziel', () => {
    const r = run('normal', false, 0, false);
    expect(r.t).toBeLessThan(90); expect(r.ev.respawn ?? 0).toBe(0); expect(r.minUp).toBeGreaterThan(0.6);
  });
  it('kommt mit Drift ins Ziel', () => {
    const r = run('drift', true, 0, false);
    expect(r.t).toBeLessThan(90); expect(r.ev.respawn ?? 0).toBe(0); expect(r.ev.boost).toBeGreaterThan(0);
  });
  it('übersteht Heuballen und Kegel', () => {
    const r = run('hindernisse', true, 0, true);
    expect(r.t).toBeLessThan(100); expect(r.minUp).toBeGreaterThan(0.3);
    run('hindernisse links', true, 2.8, true);
    run('hindernisse rechts', true, -2.8, true);
  });
  it('Vollgas ohne Lenken bleibt auf dem Berg', () => {
    const { kart, step } = setup();
    kart.frozen = false;
    let resp = 0, worst = 1;
    for (let i = 0; i < 60 * 40; i++) { step(idle); resp += kart.events.filter((e) => e.type === 'respawn').length; kart.events = []; worst = Math.min(worst, kart.up.y); }
    log(`[ohne lenken] s=${kart.where.s.toFixed(0)} respawns ${resp} minUp ${worst.toFixed(2)}`);
    expect(Number.isFinite(kart.pos.x)).toBe(true);
  });
  it('Lenkung: Kurvenradius und Ansprechzeit', () => {
    for (const v0 of [8, 15, 22]) for (const drift of [false, true]) {
      const { kart, step } = setup(false);
      kart.placeAt(30, 0, v0); kart.frozen = false;
      for (let i = 0; i < 12; i++) step(idle);
      const h0 = Math.atan2(kart.vel.x, kart.vel.z);
      let t90 = 0, peak = 0;
      for (let i = 0; i < 48; i++) {
        step({ steer: -1, brake: false, drift });
        const w = kart.ang.dot(kart.normal); if (w > peak) peak = w; if (!t90 && w > 0.6) t90 = i * DT;
      }
      const h = Math.atan2(kart.vel.x, kart.vel.z);
      log(`[lenken v${v0} drift=${drift}] Kursänderung in 0.8s ${((h - h0) * 57.3).toFixed(0)}°, Gier max ${peak.toFixed(2)} rad/s, 0.6rad/s nach ${t90.toFixed(2)}s, slip ${(Math.atan2(-kart.slip, kart.speed) * 57.3).toFixed(0)}°`);
      expect(h - h0).toBeGreaterThan(0.2);
    }
  });
});
