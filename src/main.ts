import '@fontsource/lilita-one/latin-400.css';
import './ui/style.css';
import * as THREE from 'three';
import { Input } from './core/input';
import { clamp } from './core/math';
import { canSave, load, save } from './core/store';
import { autopilot } from './physics/autopilot';
import { Sound } from './audio/sound';
import { Ghost, GhostRecorder } from './game/ghost';
import { applyStats, lookOf, statsOf } from './game/parts';
import { CUP_PRIZE, CUP_RACES, PRIZE, SaveGame, type CupState } from './game/save';
import { DRIFT_T, FOAM_SHOTS, type KartInput } from './physics/kart';
import { DEFAULT_TUNING, type Tuning } from './physics/tuning';
import { DT, initPhysics } from './physics/world';
import { Session } from './session';
import { Garage } from './render/garage';
import { ALL_TRACKS, CUP_TRACKS, trackById } from './track';
import type { TrackDef } from './track/track';
import { GarageUi, h, trackCards } from './ui/menus';
import { TuningPanel } from './ui/tuningPanel';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
type State = 'loading' | 'menu' | 'tracks' | 'garage' | 'count' | 'race' | 'done' | 'cup';
/** Einzelrennen, Cup-Lauf oder Zeitfahren */
type Mode = 'race' | 'cup' | 'time';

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

  const game = new SaveGame(), set = game.data.settings;
  const sound = new Sound();
  sound.set(set.sound, set.music);

  // ------------------------------------------------ Strecke laden
  /** Reglerwerte ohne Teile, und was daraus mit den Teilen wird */
  const base: Tuning = { ...DEFAULT_TUNING }, tune: Tuning = { ...DEFAULT_TUNING };
  const retune = () => applyStats(base, statsOf(game.data.build), tune);
  retune();
  let zoom = 0.4;
  let mode: Mode = 'race';
  const nextCupTrack = () => CUP_TRACKS[game.data.cup?.race ?? 0] ?? CUP_TRACKS[0];
  let ses = new Session(nextCupTrack(), tune, true, game.data.build, sound, set.lite);
  const dots: HTMLElement[] = [];
  const colorDot = (c: number) => { const i = h('i'); i.style.background = `#${c.toString(16).padStart(6, '0')}`; return i; };
  const buildDots = () => {
    const r = $('route');
    r.replaceChildren(); dots.length = 0;
    ses.race.racers.forEach((x, i) => {
      const d = colorDot(x.look.main);
      if (i) d.className = 'foe';
      d.style.zIndex = i ? '1' : '2';
      dots.push(d); r.append(d);
    });
  };
  const loadTrack = (def: TrackDef, opponents: boolean) => {
    if (ses.track.def === def && ses.opponents === opponents) return;
    ses.dispose();
    ses = new Session(def, tune, opponents, game.data.build, sound, set.lite);
    ses.chase.zoom = zoom;
    renderer.renderLists.dispose();
    ui.classList.toggle('racing', opponents);
    buildDots(); resize();
  };
  let garage: Garage | null = null;

  // ------------------------------------------------ Auflösung passt sich dem Gerät an
  const dprMax = () => Math.min(devicePixelRatio || 1, set.lite ? 1 : 1.75);
  let dpr = dprMax();
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    ses.cam.aspect = w / Math.max(h, 1);
    ses.cam.updateProjectionMatrix();
    garage?.resize(w, h);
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
  /** Cup-Stand vor dem Lauf: Die Endreihenfolge wird erst bei „Weiter“ endgültig. */
  let cupBefore: CupState | null = null;
  let picking: 'race' | 'time' = 'race';
  const auto = params.has('auto');
  const rec = new GhostRecorder();
  const bestKey = () => `${mode === 'time' ? 'tt' : 'best'}:${ses.track.def.id}`;
  const bestOf = (id: string, m: 'race' | 'time') => load<number | null>(`${m === 'time' ? 'tt' : 'best'}:${id}`, null);

  const setState = (s: State) => {
    state = s; ui.dataset.state = s;
    if (s === 'loading') return;
    sound.playSong(s === 'garage' ? 'garage' : s === 'count' || s === 'race' || s === 'done' ? ses.track.def.theme ?? 'farm' : 'farm');
    if (s !== 'race' && s !== 'count') sound.drive(null);
  };
  const showBest = () => { const b = load<number | null>(bestKey(), null); $('best').textContent = b ? `Beste ${fmt(b)}` : ''; };
  const say = (t: string) => { const m = $('msg'); m.textContent = t; m.classList.remove('pop'); if (t) { void m.offsetWidth; m.classList.add('pop'); } };
  const setPaused = (p: boolean, tun = false) => {
    if (p && state !== 'race' && state !== 'count') return;
    paused = p; tuning = p && tun;
    ui.classList.toggle('paused', paused); ui.classList.toggle('tuning', tuning);
    if (p) sound.drive(null);
    input.release();
  };
  /** Ladetafel zeichnen lassen, dann die (kurz blockierende) Arbeit tun */
  const loading = (f: () => void) => { setState('loading'); setTimeout(f, 60); };

  const start = () => {
    setPaused(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    ses.leaveMenu(); ses.restart(); rec.reset();
    count = mode === 'time' ? 2.4 : 3.6; lastCount = 0;
    cupBefore = null;
    const x = ses.player.kart.extra;
    ui.classList.toggle('has-extra', x !== 'none');
    $('extraName').textContent = $('tExtraName').textContent = x === 'sail' ? 'Segel' : 'Schaum';
    showBest(); setState('count'); say('');
  };
  const play = (m: Mode, def: TrackDef) => {
    mode = m;
    loading(() => {
      loadTrack(def, m !== 'time');
      ses.setGhost(m === 'time' ? Ghost.load(def.id) : null);
      start();
    });
  };
  const playCup = () => { if (!game.data.cup) game.startCup(); play('cup', nextCupTrack()); };
  const menuTexts = () => {
    const c = game.data.cup, d = game.data;
    $('bCup').firstElementChild!.textContent = c ? 'Cup fortsetzen' : 'Cup fahren';
    $('cupInfo').textContent = c ? `Lauf ${c.race + 1} von ${CUP_RACES}: ${nextCupTrack().name}` : `Drei Strecken, ein Pokal${d.cupsWon ? `. Schon ${d.cupsWon}× gewonnen` : ''}`;
    $('garageInfo').textContent = `${d.money} Taler`;
    gui.draw();
  };
  const toMenu = () => {
    setPaused(false); say(''); commitCup();
    loading(() => { loadTrack(nextCupTrack(), true); ses.setGhost(null); ses.restart(); menuTexts(); setState('menu'); });
  };
  const pickTrack = (m: 'race' | 'time') => {
    picking = m;
    $('tracksTitle').textContent = m === 'race' ? 'Einzelrennen' : 'Zeitfahren';
    trackCards(m === 'race' ? CUP_TRACKS : ALL_TRACKS, (d) => { const b = bestOf(d.id, m); return b ? `Beste ${fmt(b)}` : 'Noch keine Zeit'; }, (d) => { sound.click(); play(picking, d); });
    setState('tracks');
  };
  const openGarage = () => {
    commitCup();
    loading(() => {
      garage ??= new Garage();
      garage.show(game.data.build); garage.demo(game.data.build.extra); garage.resize(innerWidth, innerHeight);
      gui.draw(); setState('garage');
    });
  };

  // ------------------------------------------------ Ziel, Preisgeld, Cup
  const rankRow = (place: number, name: string, look: number, right: string, me: boolean) => {
    const li = h('li', me ? 'me' : '', h('span', '', `${place}.`), colorDot(look), h('span', '', name), h('span', '', right));
    return li;
  };
  const drawRanks = () => {
    const el = $('ranks');
    if (mode === 'time') { el.replaceChildren(); return; }
    const lead = ses.race.order[0].time;
    el.replaceChildren(...ses.race.order.map((r) => rankRow(r.place, r.name, r.look.main, r.time === null ? 'fährt noch' : r.time === lead ? fmt(r.time) : `+${komma(r.time - lead!)}`, r === ses.player)));
  };
  const order = () => ses.race.order.map((r) => r.name);
  /** Punkte mit der jetzigen Reihenfolge (neu) gutschreiben */
  const scoreCup = () => {
    if (!cupBefore) return;
    game.data.cup = structuredClone(cupBefore);
    game.scoreCup(order());
    // der letzte Lauf bleibt „offen“, bis die Siegerehrung gezeigt wurde
    if (game.data.cup.race < CUP_RACES) game.write();
  };
  /** Verlässt man die Zieltafel, zählt der Stand; nach dem letzten Lauf wird abgerechnet. */
  const commitCup = () => {
    if (!cupBefore) return null;
    scoreCup(); cupBefore = null;
    const table = game.standings(order()), last = game.data.cup!.race >= CUP_RACES, race = game.data.cup!.race;
    const place = table.findIndex((x) => x.name === 'Du') + 1;
    if (last) game.endCup(place);
    return { table, last, race, place };
  };
  const showCup = () => {
    const r = commitCup();
    if (!r) { toMenu(); return; }
    $('cupTitle').textContent = r.last ? ['Du gewinnst den Cup!', 'Zweiter im Cup!', 'Dritter im Cup!'][r.place - 1] ?? `Platz ${r.place} im Cup` : `Cup-Stand nach Lauf ${r.race} von ${CUP_RACES}`;
    const win = CUP_PRIZE[r.place - 1] ?? 0;
    $('cupText').textContent = r.last ? (win ? `Extra-Preisgeld: ${win} Taler` : 'Nächstes Mal klappt es. Vielleicht mit neuen Rädern?') : `Als Nächstes: ${nextCupTrack().name}`;
    $('cupRanks').replaceChildren(...r.table.map((x, i) => rankRow(i + 1, x.name, ses.race.racers.find((q) => q.name === x.name)!.look.main, `${x.points} Punkte`, x.name === 'Du')));
    $('bCupNext').textContent = r.last ? 'Neuer Cup' : 'Nächster Lauf';
    if (r.last) { sound.finish(r.place); if (win) sound.coin(3); }
    gui.draw(); setState('cup');
  };
  const finish = () => {
    setState('done'); say(''); doneT = ranksT = 0;
    const p = ses.player, time = p.time!, old = load<number | null>(bestKey(), null);
    const record = old === null || time < old;
    if (record) save(bestKey(), time);
    if (mode === 'time' && record) rec.store(ses.track.def.id, time, lookOf(game.data.build));
    const racing = mode !== 'time';
    if (mode === 'cup' && game.data.cup) { cupBefore = structuredClone(game.data.cup); scoreCup(); }
    $('doneTitle').textContent = racing ? ['Gewonnen!', 'Zweiter Platz!', 'Dritter Platz!'][p.place - 1] ?? `Platz ${p.place}` : record && old ? 'Neue Bestzeit!' : 'Im Ziel!';
    $('doneTime').textContent = fmt(time);
    const bits: string[] = [];
    if (old) bits.push(record ? `Bestzeit, ${komma(old - time)} s schneller` : `${komma(time - old)} s hinter deiner Bestzeit`);
    else if (!racing) bits.push('Dein Geist fährt ab jetzt mit');
    bits.push(ses.crashes ? `${ses.crashes} ${ses.crashes === 1 ? 'Crash' : 'Crashs'}` : 'kein Crash');
    if (ses.hens) bits.push(`${ses.hens} ${ses.hens === 1 ? 'Huhn' : 'Hühner'} aufgescheucht`);
    bits.push(`${ses.models[0].partsLeft} von ${ses.models[0].partsTotal} Teilen noch dran`);
    $('doneInfo').textContent = bits.join(', ');
    const prize = racing ? PRIZE[p.place - 1] ?? 0 : 0;
    $('prize').textContent = prize ? `+${prize} Taler` : '';
    if (prize) { game.earn(prize); setTimeout(() => sound.coin(2), 900); }
    $('bNext').hidden = mode !== 'cup'; $('bAgain').hidden = $('bShop').hidden = mode === 'cup';
    sound.finish(racing ? p.place : record ? 1 : 4);
    drawRanks();
  };

  const input = new Input($('pad'), $('knob'), $('base'), { brake: $('tBrake'), drift: $('tDrift'), extra: $('tExtra') });
  input.onTouchUsed = () => ui.classList.add('touch');
  input.onAction = (a) => {
    if (state === 'loading') return;
    if (a === 'confirm') {
      if (paused) setPaused(false);
      else if (state === 'menu') playCup();
      else if (state === 'cup') playCup();
      else if (state === 'done' && doneT > 0.4) { if (mode === 'cup') showCup(); else start(); }
    } else if (a === 'restart') { if (state === 'race' || state === 'count' || (state === 'done' && mode !== 'cup')) start(); }
    else if (a === 'pause') { if (state === 'tracks' || state === 'garage') toMenu(); else setPaused(!paused); }
    else if (a === 'tuning') setPaused(!tuning, true);
    else if (a === 'respawn' && state === 'race' && !paused) ses.player.kart.respawn();
  };
  // Ton freischalten: iPadOS akzeptiert nur echte Berührungen
  for (const t of ['pointerup', 'touchend', 'keydown', 'click']) addEventListener(t, () => sound.unlock(), true);
  const click = (id: string, f: () => void) => $(id).addEventListener('click', () => { sound.click(); f(); });
  click('bCup', playCup); click('bRace', () => pickTrack('race')); click('bTime', () => pickTrack('time')); click('bGarage', openGarage);
  click('bAgain', start); click('bRestart', start); click('bPRestart', start); click('bNext', showCup); click('bShop', openGarage);
  click('bCupNext', playCup); click('bCupShop', openGarage); click('bCupMenu', toMenu);
  click('bMenu', toMenu); click('bMenu2', toMenu);
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { sound.click(); toMenu(); }));
  click('bPause', () => setPaused(true)); click('bResume', () => setPaused(false));
  click('bTune', () => setPaused(true, true)); click('bTuneClose', () => setPaused(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { setPaused(true, tuning); sound.suspend(); } else sound.resume(); });

  // Schalter für Ton, Musik und Details (im Menü und in der Pause)
  const drawToggles = () => document.querySelectorAll<HTMLElement>('.toggles').forEach((box) => {
    box.replaceChildren(...([['sound', 'Geräusche'], ['music', 'Musik'], ['lite', 'Weniger Details']] as const).map(([k, name]) => {
      const b = h('button', '', name);
      b.type = 'button'; b.dataset.set = k; b.setAttribute('aria-pressed', String(set[k]));
      b.addEventListener('click', () => {
        set[k] = !set[k]; game.write(); sound.set(set.sound, set.music); sound.click();
        if (k === 'lite') { dpr = dprMax(); drops = 0; ses.setLite(set.lite); resize(); }
        drawToggles();
      });
      return b;
    }));
  });
  drawToggles();
  $('nosave').hidden = canSave;

  const gui = new GarageUi(game, {
    change: (p, bought) => {
      if (bought) sound.hammer(); else sound.click();
      retune(); ses.setBuild(game.data.build);
      garage?.show(game.data.build, true);
      if (p.slot === 'extra') garage?.demo(p.id);
    },
    nope: () => sound.nope(),
    slot: () => sound.click(),
  });

  const panel = new TuningPanel($('sliders'), (v) => {
    const { zoom: z, ...t } = v;
    Object.assign(base, t); retune();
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
    if (state === 'race') {
      if (ses.player.time !== null) finish();
      else if (mode === 'time') rec.record(ses.race.time, ses.player.kart);
    }
    if (state === 'count') {
      count -= DT;
      const c = Math.ceil(count / 0.8);
      if (c !== lastCount && c > 0) {
        lastCount = c;
        if (c <= 3) { say(String(c)); sound.beep(); }
        if (mode !== 'time' && c <= 4) ses.introduce([4, 0, 1, 2][c - 1]);
      }
      if (count <= 0) {
        ses.race.go(); setState('race'); say('LOS!'); sound.beep(true);
        setTimeout(() => { if ($('msg').textContent === 'LOS!') say(''); }, 700);
      }
    }
    return auto ? autopilot(ses.player.kart, ses.track) : input.read();
  };

  // ------------------------------------------------ Schleife
  const el = { time: $('time'), kmh: $('kmh'), charge: $('charge'), place: $('placeN'), draft: $('draft'), ex: [$('extraHud'), $('tExtra')], gauge: [$('extraGauge'), $('tExtraGauge')] };
  let last = performance.now(), frames = 0, fpsT = 0, fps = 0, shownPlace = 0, shownExtra = -1;
  const draw = () => (state === 'garage' && garage ? renderer.render(garage.scene, garage.cam) : renderer.render(ses.scene, ses.cam));
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const raw = now - last; last = now;
    fpsT += raw; if (++frames >= 30) { fps = (frames * 1000) / fpsT; frames = fpsT = 0; }
    if (state === 'loading') return;
    if (!paused) { adapt(raw); tick(clamp(raw / 1000, 0.0005, 0.1)); }
    draw();
  };
  const tick = (dt: number) => {
    if (state === 'garage') { garage!.update(dt); return; }
    const menu = state === 'menu' || state === 'tracks';
    ses.update(dt, menu ? 'menu' : 'drive', onStep);
    if (state === 'done') {
      doneT += dt; ranksT += dt;
      if (ranksT > 0.3) { ranksT = 0; drawRanks(); }
      return;
    }
    if (menu || state === 'cup') return;
    const k = ses.player.kart, { startS, finishS } = ses.track.def;
    if (state === 'race') sound.drive(k);
    el.time.textContent = fmt(ses.race.time);
    el.kmh.textContent = String(Math.round(Math.abs(k.speed) * KMH));
    el.charge.style.transform = `scaleX(${k.drifting ? Math.min(1, k.driftTime / DRIFT_T[1]) : k.boostTime > 0 ? k.boostTime / 1.15 : 0})`;
    el.charge.dataset.l = String(k.drifting ? k.driftLevel : k.boostTime > 0 ? 2 : 0);
    el.draft.classList.toggle('on', k.draft > 0.35);
    if (shownPlace !== ses.player.place) { shownPlace = ses.player.place; el.place.textContent = String(shownPlace); }
    if (k.extra !== 'none') {
      const v = Math.round((k.extra === 'sail' ? k.wind : k.shots / FOAM_SHOTS) * 100);
      if (v !== shownExtra) { shownExtra = v; for (const g of el.gauge) g.style.setProperty('--v', `${v}%`); for (const e of el.ex) e.classList.toggle('empty', v < 4); }
    }
    ses.race.racers.forEach((r, i) => { dots[i].style.left = `${clamp((r.kart.where.s - startS) / (finishS - startS), 0, 1) * 100}%`; });
  };

  if (import.meta.env.DEV || params.has('debug')) {
    Object.assign(window, {
      __game: {
        sim: (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) tick(1 / 30); draw(); },
        setPaused, renderer, game, sound, Sound,
        play: (m: Mode, id: string) => play(m, trackById(id)),
        get ses() { return ses; }, get kart() { return ses.player.kart; }, get track() { return ses.track; }, get model() { return ses.models[0]; }, get race() { return ses.race; },
        get fps() { return fps; }, get state() { return state; }, get time() { return ses.race.time; }, get dpr() { return dpr; },
      },
    });
  }
  ses.chase.zoom = zoom;
  ui.classList.add('racing');
  buildDots(); resize(); menuTexts();
  setState('menu');
  if (auto) { if (params.has('test')) play('time', trackById('test')); else play('race', trackById(params.get('track') ?? 'hen')); }
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  $('load').textContent = `Das Spiel konnte nicht starten: ${e instanceof Error ? e.message : e}`;
});
