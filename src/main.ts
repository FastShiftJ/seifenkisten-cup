import '@fontsource/lilita-one/latin-400.css';
import './ui/style.css';
import * as THREE from 'three';
import { Input } from './core/input';
import { clamp } from './core/math';
import { load, save } from './core/store';
import { autopilot } from './physics/autopilot';
import { DRIFT_T, Kart } from './physics/kart';
import { DEFAULT_TUNING, type Tuning } from './physics/tuning';
import { DT, PhysicsWorld, initPhysics } from './physics/world';
import { ChaseCamera } from './render/chaseCamera';
import { Effects } from './render/effects';
import { KartModel } from './render/kartModel';
import { PropView, buildScenery, buildSky, cullFar } from './render/scenery';
import { FOG } from './render/toon';
import { Track } from './track/track';
import { testTrack } from './track/testTrack';
import { TuningPanel } from './ui/tuningPanel';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
type State = 'loading' | 'menu' | 'count' | 'race' | 'done';

const fmt = (t: number) => {
  const c = Math.floor(t * 100);
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')},${String(c % 100).padStart(2, '0')}`;
};
/** Anzeige-Tempo: Comic-km/h, etwas übertrieben. */
const KMH = 3.6;

async function boot() {
  await Promise.all([initPhysics(), document.fonts.load('40px "Lilita One"').catch(() => {})]);
  const ui = $('ui');
  if (matchMedia('(pointer: coarse)').matches) ui.classList.add('touch');

  // ------------------------------------------------ Welt
  const track = new Track(testTrack);
  const tune: Tuning = { ...DEFAULT_TUNING };
  const pw = new PhysicsWorld(track, tune.gravity);
  const kart = new Kart(pw.world, track, tune);

  const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG, 130, 520);
  const sun = new THREE.DirectionalLight(0xfff3da, 2.75);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 160 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xd9f1ff, 0xd9e8b0, 1.35));
  const SUN = new THREE.Vector3(-0.5, 1, -0.42).normalize();

  const sky = buildSky();
  const scenery = buildScenery(track);
  scene.add(sky, scenery);
  const props = new PropView(pw);
  scene.add(props.group);
  const chase = new ChaseCamera(track);
  scene.add(chase.cam);
  const model = new KartModel(scene, kart, pw.world);
  const fx = new Effects(scene, chase.cam);

  // ------------------------------------------------ Auflösung passt sich dem Gerät an
  const maxDpr = Math.min(devicePixelRatio || 1, 2);
  let dpr = Math.min(maxDpr, 1.75);
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    chase.cam.aspect = w / Math.max(h, 1);
    chase.cam.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  let slowSum = 0, slowN = 0, steps = 0;
  const adapt = (ms: number) => {
    if (ms > 100) return;
    slowSum += ms;
    if (++slowN < 90) return;
    const avg = slowSum / slowN;
    slowSum = slowN = 0;
    if (avg > 19.5 && steps < 4 && dpr > 0.9) { dpr = Math.max(0.85, dpr * 0.84); steps++; resize(); }
  };

  // ------------------------------------------------ Spielzustand
  let state: State = 'menu', paused = false, tuning = false;
  let time = 0, count = 0, doneT = 0, falls = 0, crashes = 0, orbit = 0, lastWord = -9, clock = 0;
  let best = load<number | null>('best:test', null);
  const auto = params.has('auto');

  const setState = (s: State) => { state = s; ui.dataset.state = s; };
  const showBest = () => { $('best').textContent = best ? `Beste ${fmt(best)}` : ''; };
  const say = (t: string) => { const m = $('msg'); m.textContent = t; m.classList.remove('pop'); if (t) { void m.offsetWidth; m.classList.add('pop'); } };
  const setPaused = (p: boolean, tun = false) => {
    if (p && state !== 'race' && state !== 'count') return;
    paused = p; tuning = p && tun;
    ui.classList.toggle('paused', paused); ui.classList.toggle('tuning', tuning);
    input.release();
  };

  const start = () => {
    setPaused(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    pw.resetProps(); props.update(true);
    model.repair(); fx.clear();
    kart.frozen = true; kart.events = [];
    kart.placeAt(track.def.startS, 0, 0);
    chase.snap(kart);
    time = falls = crashes = 0; count = 2.4; lastCount = 0;
    showBest(); setState('count'); say('');
  };
  let lastCount = 0;

  const finish = () => {
    setState('done'); say(''); doneT = 0;
    const record = best === null || time < best;
    const old = best;
    if (record) { best = time; save('best:test', time); }
    $('doneTitle').textContent = record && old ? 'Neue Bestzeit!' : 'Im Ziel!';
    $('doneTime').textContent = fmt(time);
    const bits = [];
    if (old) bits.push(record ? `${(old - time).toFixed(2).replace('.', ',')} s schneller` : `${(time - old).toFixed(2).replace('.', ',')} s hinter der Bestzeit`);
    bits.push(crashes ? `${crashes} ${crashes === 1 ? 'Crash' : 'Crashs'}` : 'kein Crash');
    bits.push(`${model.partsLeft} von ${model.partsTotal} Teilen noch dran`);
    $('doneInfo').textContent = bits.join(', ');
  };

  const input = new Input($('pad'), $('knob'), $('base'), { brake: $('tBrake'), drift: $('tDrift') });
  input.onTouchUsed = () => ui.classList.add('touch');
  input.onAction = (a) => {
    if (a === 'confirm') { if (paused) setPaused(false); else if (state === 'menu' || (state === 'done' && doneT > 0.4)) start(); }
    else if (a === 'restart') { if (state !== 'menu') start(); }
    else if (a === 'pause') setPaused(!paused);
    else if (a === 'tuning') setPaused(!tuning, true);
    else if (a === 'respawn' && state === 'race' && !paused) kart.respawn();
  };
  const click = (id: string, f: () => void) => $(id).addEventListener('click', f);
  click('bStart', start); click('bAgain', start); click('bRestart', start); click('bPRestart', start);
  click('bPause', () => setPaused(true)); click('bResume', () => setPaused(false));
  click('bTune', () => setPaused(true, true)); click('bTuneClose', () => setPaused(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true, tuning); });

  const panel = new TuningPanel($('sliders'), (v) => {
    const { zoom, ...t } = v;
    Object.assign(tune, t);
    chase.zoom = zoom;
    pw.world.gravity = { x: 0, y: -tune.gravity, z: 0 };
  });
  click('bReset', () => { panel.reset(); $('copyOut').textContent = ''; });
  click('bCopy', () => {
    const t = panel.summary();
    $('copyOut').textContent = t;
    navigator.clipboard?.writeText(t).catch(() => {});
  });

  // ------------------------------------------------ Ereignisse aus der Physik
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const word = (t: string, color?: string, size?: number) => {
    if (clock - lastWord < 0.6) return;
    lastWord = clock;
    fx.word(t, kart.pos, color, size);
  };
  let lastDrop = -9, lastCull = -9;
  const drop = (dir: THREE.Vector3) => { if (clock - lastDrop > 0.5 && model.dropPart(dir)) lastDrop = clock; };
  const handleEvents = () => {
    for (const e of kart.events) {
      if (e.type === 'crash') {
        chase.bump(clamp(e.force / 11, 0.12, 0.9));
        model.jolt(e.force);
        fx.burst(kart.pos, Math.round(clamp(e.force * 2, 3, 16)), 6, 0.2);
        if (e.force > 3.4) {
          if (clock - lastWord > 0.6) crashes++;
          word(pick(['KRACH!', 'RUMMS!', 'KNACK!', 'SCHEPPER!']), e.force > 8 ? '#e8412f' : '#ff8a1f', e.force > 8 ? 3.4 : 2.6);
          drop(e.dir);
          if (e.force > 9) model.dropPart(e.dir);
        }
      } else if (e.type === 'land') {
        model.jolt(e.force * 0.62);
        chase.bump(clamp((e.force - 4) / 20, 0, 0.55));
        if (e.air > 0.45) {
          for (const w of kart.wheels) fx.burst(_v.copy(w.mount).setY(w.mount.y - w.drop - 0.2).applyMatrix4(model.root.matrixWorld), 4, 4.5, 0.26, 0xf7e2b8);
          word(pick(['BOING!', 'PLUMPS!', 'HOPPLA!']), '#ffd23c', 2.4);
        }
        if (e.force > 15) drop(kart.fwd);
      } else if (e.type === 'boost') {
        fx.burst(kart.pos, 10, 4, 0.28, e.level === 2 ? 0xff8a1f : 0xffd23c);
        word(e.level === 2 ? 'WUSCH!' : 'ZACK!', e.level === 2 ? '#2f8fe0' : '#25b8a5', 2.3);
        model.jolt(3);
      } else if (e.type === 'respawn') {
        falls++;
        fx.burst(kart.pos, 14, 4, 0.4); chase.snap(kart);
      }
    }
    kart.events.length = 0;
  };

  const stepPhysics = () => {
    let i = input.read();
    if (auto) i = autopilot(kart, track);
    if (state === 'done') {
      // hinter dem Ziel ausrollen
      const a = autopilot(kart, track, { drift: false, line: 0 });
      i = { steer: a.steer, brake: kart.speed > 5 || kart.where.s > track.def.finishS + 40, drift: false };
      if (kart.speed < 2.5 && kart.where.s > track.def.finishS + 25) kart.frozen = true;
    }
    pw.armSigns(kart.pos);
    kart.preStep(i);
    pw.world.step();
    kart.postStep();
    if (state === 'race') {
      time += DT;
      if (kart.where.s >= track.def.finishS) finish();
    } else if (state === 'count') {
      count -= DT;
      const c = Math.ceil(count / 0.8);
      if (c !== lastCount && c > 0) { lastCount = c; say(String(c)); }
      if (count <= 0) { kart.frozen = false; setState('race'); say('LOS!'); setTimeout(() => { if ($('msg').textContent === 'LOS!') say(''); }, 700); }
    }
    handleEvents();
  };

  // ------------------------------------------------ Schleife
  const el = { time: $('time'), kmh: $('kmh'), charge: $('charge'), dot: $('dot') };
  let last = performance.now(), acc = 0, frames = 0, fpsT = 0, fps = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const raw = now - last; last = now;
    const dt = clamp(raw / 1000, 0.0005, 0.1);
    fpsT += raw; if (++frames >= 30) { fps = (frames * 1000) / fpsT; frames = fpsT = 0; }
    if (!paused) { adapt(raw); tick(dt); }
    renderer.render(scene, chase.cam);
  };
  const tick = (dt: number) => {
    clock += dt;
    acc += dt;
    while (acc >= DT) { stepPhysics(); acc -= DT; }
    if (state === 'done') doneT += dt;

    model.update(acc / DT, dt);
    model.root.updateMatrixWorld(true);
    fx.update(kart, model.root, dt);
    props.update();

    if (state === 'menu') {
      orbit += dt * (chase.calm ? 0 : 0.25);
      const p = model.root.position, a = kart.where.heading + 0.75 + Math.sin(orbit) * 0.35, wide = innerWidth > 700;
      chase.cam.position.set(p.x + Math.sin(a) * 4.4, p.y + 1.25, p.z + Math.cos(a) * 4.4);
      // Kiste rechts neben die Tafel rücken
      const off = wide ? 1.15 : 0;
      chase.cam.lookAt(p.x - Math.cos(a) * -off * -1, p.y + (wide ? 0.45 : -0.6), p.z + Math.sin(a) * -off * -1);
    } else chase.update(kart, model.root, dt);

    if (clock - lastCull > 0.4) { lastCull = clock; cullFar(scenery, chase.cam.position); }
    sky.position.set(chase.cam.position.x, chase.cam.position.y * 0.97, chase.cam.position.z);
    // Schattenkamera folgt, auf Texel gerundet gegen Flimmern
    const g = 68 / 1536 * 8, f = kart.fwd, tp = model.root.position;
    sun.target.position.set(Math.round((tp.x + f.x * 16) / g) * g, Math.round(tp.y / g) * g, Math.round((tp.z + f.z * 16) / g) * g);
    sun.position.copy(sun.target.position).addScaledVector(SUN, 80);

    if (state === 'race' || state === 'count') {
      el.time.textContent = fmt(time);
      el.kmh.textContent = String(Math.round(Math.max(0, Math.abs(kart.speed)) * KMH));
      el.charge.style.transform = `scaleX(${kart.drifting ? Math.min(1, kart.driftTime / DRIFT_T[1]) : kart.boostTime > 0 ? kart.boostTime / 1.15 : 0})`;
      el.charge.dataset.l = String(kart.drifting ? kart.driftLevel : kart.boostTime > 0 ? 2 : 0);
      const span = track.def.finishS - track.def.startS;
      el.dot.style.left = `${clamp((kart.where.s - track.def.startS) / span, 0, 1) * 100}%`;
    }
  };

  if (import.meta.env.DEV || params.has('debug')) {
    Object.assign(window, { __game: { sim: (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) tick(1 / 30); renderer.render(scene, chase.cam); }, setPaused, kart, track, start, renderer, chase, model, get fps() { return fps; }, get state() { return state; }, get time() { return time; }, get dpr() { return dpr; } } });
  }
  chase.snap(kart);
  for (let i = 0; i < 60; i++) { kart.preStep({ steer: 0, brake: false, drift: false }); pw.world.step(); kart.postStep(); }
  kart.events.length = 0;
  setState('menu');
  if (auto) start();
  requestAnimationFrame(frame);
}
const _v = new THREE.Vector3();

boot().catch((e) => {
  console.error(e);
  $('load').textContent = `Das Spiel konnte nicht starten: ${e instanceof Error ? e.message : e}`;
});
