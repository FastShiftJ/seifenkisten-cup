import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Ghost, GhostRecorder } from '../src/game/ghost';
import { PARTS, START_BUILD, lookOf, partById } from '../src/game/parts';
import { CUP_PRIZE, SaveGame } from '../src/game/save';
import type { Kart } from '../src/physics/kart';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
});
const NAMES = ['Du', 'A', 'B', 'C', 'D', 'E'];

describe('Spielstand', () => {
  it('kauft, montiert und merkt sich alles', () => {
    const g = new SaveGame(), wood = partById('wood')!;
    expect(g.buy(wood)).toBe(false);
    g.earn(100);
    expect(g.buy(wood)).toBe(true);
    expect(g.buy(wood)).toBe(false);
    expect(g.fit(partById('race')!)).toBe(false);
    const h = new SaveGame();
    expect(h.data.money).toBe(60 + 100 - wood.price);
    expect(h.data.build.wheels).toBe('wood');
  });
  it('übersteht kaputte Daten', () => {
    for (const bad of ['{', 'null', '7', '{"money":"viel","owned":[1,"xyz"],"build":{"frame":"race","wheels":"race"},"cup":{"race":9}}']) {
      mem.set('seifenkisten:save', bad);
      const g = new SaveGame();
      expect(g.data.build).toEqual(START_BUILD);
      expect(g.data.cup).toBeNull();
      expect(g.data.money).toBe(60);
    }
  });
  it('wertet den Cup', () => {
    const g = new SaveGame();
    g.startCup();
    g.scoreCup(['A', ...NAMES.filter((n) => n !== 'A')]); g.write();
    expect(new SaveGame().data.cup).toEqual({ race: 1, points: { A: 10, Du: 7, B: 5, C: 3, D: 2, E: 1 } });
    g.scoreCup(NAMES); g.scoreCup(NAMES);
    const t = g.standings(NAMES);
    expect(t[0]).toEqual({ name: 'Du', points: 27 });
    g.endCup(1);
    expect(g.data.money).toBe(60 + CUP_PRIZE[0]);
    expect(g.data.cupsWon).toBe(1);
  });
  it('holt die Siegerehrung nach, wenn der Tab zu früh zuging', () => {
    const g = new SaveGame();
    g.startCup(); g.scoreCup(NAMES); g.scoreCup(NAMES); g.scoreCup(NAMES); g.write();
    const h = new SaveGame();
    expect(h.data.cup).toBeNull(); expect(h.data.cupsWon).toBe(1); expect(h.data.money).toBe(60 + CUP_PRIZE[0]);
  });
  it('alle Teile haben eindeutige Namen und Preise', () => {
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(PARTS.length);
  });
});

it('Geist fährt die aufgezeichnete Linie nach', () => {
  const k = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() } as unknown as Kart, r = new GhostRecorder(), Y = new THREE.Vector3(0, 1, 0);
  const pose = (t: number) => { k.pos.set(Math.sin(t) * 20, 300 - t * 4, t * 20); k.quat.setFromAxisAngle(Y, t * 0.7); };
  for (let i = 0; i <= 600; i++) { pose(i / 60); r.record(i / 60, k); }
  r.store('x', 10, lookOf(START_BUILD));
  const g = Ghost.load('x')!, out: number[] = [];
  expect(g.time).toBe(10);
  for (const t of [0, 0.33, 4.72, 9.95]) {
    expect(g.at(t, out)).toBe(true); pose(t);
    expect(Math.hypot(out[0] - k.pos.x, out[1] - k.pos.y, out[2] - k.pos.z)).toBeLessThan(0.1);
    expect(Math.abs(out[3] * k.quat.x + out[4] * k.quat.y + out[5] * k.quat.z + out[6] * k.quat.w)).toBeGreaterThan(0.999);
  }
  expect(g.at(11, out)).toBe(false);
  expect(Ghost.load('gibtsnicht')).toBeNull();
});
