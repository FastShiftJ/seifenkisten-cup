import '@fontsource/lilita-one/latin-400.css';
import './ui/style.css';
import * as THREE from 'three';
import { Input } from './core/input';
import { clamp } from './core/math';
import { load, save } from './core/store';
import { autopilot } from './physics/autopilot';
import { DRIFT_T, type KartInput } from './physics/kart';
import { DEFAULT_TUNING, type Tuning } from './physics/tuning';
import { DT, initPhysics } from './physics/world';
import { Session } from './session';
import { henTrack } from './track/henTrack';
import { testTrack } from './track/testTrack';
import { TuningPanel } from './ui/tuningPanel';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
type State = 'loading' | 'menu' | 'count' | 'race' | 'done';
type Mode = 'race' | 'test';

const fmt = (t: number) => {
  const c = Math.floor(t * 100);
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')},${String(c % 100).padStart(2, '0')}`;
};
const komma = (t: number, n = 2) => t.toFixed(n).replace('.', ',');
const KMH = 3.6;

async function boot() {
  await Promise.all([initPhysics(), document.fonts.load('40px "Lilita One"').catch(() => {})]);
  const ui = $('ui');
  if (matchMedia('(pointer: coarse)').matches) ui.classList.add('touch');

  const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // ------------------------------------------------ Strecke laden
  const tune: Tuning = { ...DEFAULT_TUNING };
  let zoom = 0.4;
  let mode: Mode = 'race';
  let ses = new Session(henTrack, tune, true);
  const dots: HTMLElement[] = [];
  const buildDots = () => {
    const r = $('route');
    r.replaceChildren(); dots.length = 0;
    ses.race.racers.forEach((x, i) => {
      const d = document.createElement('i');
      if (i) d.className = 'foe';
      d.style.background = `#${x.look.main.toString(16).padStart(6, '0')}`;
      d.style.zIndex = i ? '1' : '2';
      dots.push(d); r.append(d);
    });
  };
  const loadMode = (m: Mode) => {
    if (m === mode) return;
    mode = m;
    ses.dispose();
    ses = new Session(m === 'race' ? henTrack : testTrack, tune, m === 'race');
    ses.chase.zoom = zoom;
    renderer.renderLists.dispose();
    ui.classList.toggle('racing', m === 'race');
    buildDots(); resize();
  };

  // ------------------------------------------------ Auflösung passt sich dem Gerät an
  let dpr = Math.min(devicePixelRatio || 1, 1.75);
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    ses.cam.aspect = w / Math.max(h, 1);
    ses.cam.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  let slowSum = 0, slowN = 0, drops = 0;
  const adapt = (ms: number) => {
    if (ms > 100) return;
    slowSum += ms;
    if (++slowN < 90) return;
    const avg = slowSum / slowN;
    slowSum = slowN = 0;
    if (avg > 19.5 && drops < 4 && dpr > 0.9) { dpr = Math.max(0.85, dpr * 0.84); drops++; resize(); }
  };

  // ------------------------------------------------ Spielzustand
  let state: State = 'menu', paused = false, tuning = false;
  let count = 0, lastCount = 0, doneT = 0, ranksT = 0;
  const auto = params.has('auto');
  const bestKey = () => `best:${ses.track.def.id}`;

  const setState = (s: State) => { state = s; ui.dataset.state = s; };
  const showBest = () => { const b = load<number | null>(bestKey(), null); $('best').textContent = b ? `Beste ${fmt(b)}` : ''; };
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
    ses.leaveMenu(); ses.restart();
    count = mode === 'race' ? 3.6 : 2.4; lastCount = 0;
    showBest(); setState('count'); say('');
  };
  const play = (m: Mode) => {
    if (m === mode) { start(); return; }
    setState('loading');
    // erst die Ladetafel zeichnen lassen, dann bauen
    setTimeout(() => { loadMode(m); start(); }, 60);
  };
  const toMenu = () => {
    setPaused(false); say('');
    setState('loading');
    setTimeout(() => { loadMode('race'); ses.restart(); setState('menu'); }, 60);
  };

  const drawRanks = () => {
    const el = $('ranks');
    if (mode !== 'race') { el.replaceChildren(); return; }
    const lead = ses.race.order[0].time;
    el.replaceChildren(...ses.race.order.map((r) => {
      const li = document.createElement('li');
      if (r === ses.player) li.className = 'me';
      const dot = document.createElement('i');
      dot.style.background = `#${r.look.main.toString(16).padStart(6, '0')}`;
      const cells = [`${r.place}.`, null, r.name, r.time === null ? 'fährt noch' : r.time === lead ? fmt(r.time) : `+${komma(r.time - lead!)}`];
      for (const c of cells) { if (c === null) li.append(dot); else { const s = document.createElement('span'); s.textContent = c; li.append(s); } }
      return li;
    }));
  };
  const finish = () => {
    setState('done'); say(''); doneT = ranksT = 0;
    const p = ses.player, time = p.time!, old = load<number | null>(bestKey(), null);
    const record = old === null || time < old;
    if (record) save(bestKey(), time);
    const racing = mode === 'race';
    $('doneTitle').textContent = racing ? ['Gewonnen!', 'Zweiter Platz!', 'Dritter Platz!'][p.place - 1] ?? `Platz ${p.place}` : record && old ? 'Neue Bestzeit!' : 'Im Ziel!';
    $('doneTime').textContent = fmt(time);
    const bits: string[] = [];
    if (old) bits.push(record ? `Bestzeit, ${komma(old - time)} s schneller` : `${komma(time - old)} s hinter deiner Bestzeit`);
    bits.push(ses.crashes ? `${ses.crashes} ${ses.crashes === 1 ? 'Crash' : 'Crashs'}` : 'kein Crash');
    if (ses.hens) bits.push(`${ses.hens} ${ses.hens === 1 ? 'Huhn' : 'Hühner'} aufgescheucht`);
    bits.push(`${ses.models[0].partsLeft} von ${ses.models[0].partsTotal} Teilen noch dran`);
    $('doneInfo').textContent = bits.join(', ');
    drawRanks();
  };

  const input = new Input($('pad'), $('knob'), $('base'), { brake: $('tBrake'), drift: $('tDrift') });
  input.onTouchUsed = () => ui.classList.add('touch');
  input.onAction = (a) => {
    if (state === 'loading') return;
    if (a === 'confirm') { if (paused) setPaused(false); else if (state === 'menu') play('race'); else if (state === 'done' && doneT > 0.4) start(); }
    else if (a === 'restart') { if (state !== 'menu') start(); }
    else if (a === 'pause') setPaused(!paused);
    else if (a === 'tuning') setPaused(!tuning, true);
    else if (a === 'respawn' && state === 'race' && !paused) ses.player.kart.respawn();
  };
  const click = (id: string, f: () => void) => $(id).addEventListener('click', f);
  click('bStart', () => play('race')); click('bTest', () => play('test'));
  click('bAgain', start); click('bRestart', start); click('bPRestart', start);
  click('bMenu', toMenu); click('bMenu2', toMenu);
  click('bPause', () => setPaused(true)); click('bResume', () => setPaused(false));
  click('bTune', () => setPaused(true, true)); click('bTuneClose', () => setPaused(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true, tuning); });

  const panel = new TuningPanel($('sliders'), (v) => {
    const { zoom: z, ...t } = v;
    Object.assign(tune, t);
    zoom = ses.chase.zoom = z;
  });
  click('bReset', () => { panel.reset(); $('copyOut').textContent = ''; });
  click('bCopy', () => {
    const t = panel.summary();
    $('copyOut').textContent = t;
    navigator.clipboard?.writeText(t).catch(() => {});
  });

  // ------------------------------------------------ ein Physikschritt
  const onStep = (): KartInput => {
    if (state === 'race' && ses.player.time !== null) finish();
    if (state === 'count') {
      count -= DT;
      const c = Math.ceil(count / 0.8);
      if (c !== lastCount && c > 0) {
        lastCount = c;
        if (c <= 3) say(String(c));
        if (mode === 'race' && c <= 4) ses.introduce([4, 0, 1, 2][c - 1]);
      }
      if (count <= 0) {
        ses.race.go(); setState('race'); say('LOS!');
        setTimeout(() => { if ($('msg').textContent === 'LOS!') say(''); }, 700);
      }
    }
    return auto ? autopilot(ses.player.kart, ses.track) : input.read();
  };

  // ------------------------------------------------ Schleife
  const el = { time: $('time'), kmh: $('kmh'), charge: $('charge'), place: $('placeN'), draft: $('draft') };
  let last = performance.now(), frames = 0, fpsT = 0, fps = 0, shownPlace = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const raw = now - last; last = now;
    fpsT += raw; if (++frames >= 30) { fps = (frames * 1000) / fpsT; frames = fpsT = 0; }
    if (state === 'loading') return;
    if (!paused) { adapt(raw); tick(clamp(raw / 1000, 0.0005, 0.1)); }
    renderer.render(ses.scene, ses.cam);
  };
  const tick = (dt: number) => {
    ses.update(dt, state === 'menu' ? 'menu' : 'drive', onStep);
    if (state === 'done') {
      doneT += dt; ranksT += dt;
      if (ranksT > 0.3) { ranksT = 0; drawRanks(); }
      return;
    }
    if (state === 'menu') return;
    const k = ses.player.kart, { startS, finishS } = ses.track.def;
    el.time.textContent = fmt(ses.race.time);
    el.kmh.textContent = String(Math.round(Math.abs(k.speed) * KMH));
    el.charge.style.transform = `scaleX(${k.drifting ? Math.min(1, k.driftTime / DRIFT_T[1]) : k.boostTime > 0 ? k.boostTime / 1.15 : 0})`;
    el.charge.dataset.l = String(k.drifting ? k.driftLevel : k.boostTime > 0 ? 2 : 0);
    el.draft.classList.toggle('on', k.draft > 0.35);
    if (shownPlace !== ses.player.place) { shownPlace = ses.player.place; el.place.textContent = String(shownPlace); }
    ses.race.racers.forEach((r, i) => { dots[i].style.left = `${clamp((r.kart.where.s - startS) / (finishS - startS), 0, 1) * 100}%`; });
  };

  if (import.meta.env.DEV || params.has('debug')) {
    Object.assign(window, {
      __game: {
        sim: (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) tick(1 / 30); renderer.render(ses.scene, ses.cam); },
        setPaused, renderer, play,
        get ses() { return ses; }, get kart() { return ses.player.kart; }, get track() { return ses.track; }, get model() { return ses.models[0]; }, get race() { return ses.race; },
        get fps() { return fps; }, get state() { return state; }, get time() { return ses.race.time; }, get dpr() { return dpr; },
      },
    });
  }
  ses.chase.zoom = zoom;
  ui.classList.add('racing');
  buildDots(); resize();
  setState('menu');
  if (auto) play(params.has('test') ? 'test' : 'race');
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  $('load').textContent = `Das Spiel konnte nicht starten: ${e instanceof Error ? e.message : e}`;
});
