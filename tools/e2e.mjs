// Echte Bedienung prüfen: node tools/e2e.mjs desktop|ipad|phone rennen|cup|fahren|geist|ton [URL]
// Die Teile sind unabhängig und können gleichzeitig laufen.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
const [, , kind = 'desktop', part = 'rennen', url = 'http://localhost:4173/?debug'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctxOpt = kind === 'ipad' ? { ...devices['iPad Pro 11 landscape'] } : kind === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 720 } };
delete ctxOpt.defaultBrowserType;
if (kind !== 'desktop') ctxOpt.deviceScaleFactor = 1;
const ctx = await b.newContext(ctxOpt), p = await ctx.newPage();
let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FEHL'} [${kind}/${part}] ${n} ${x}`); };
p.on('console', (m) => m.type() === 'error' && ok('Konsole', false, m.text().slice(0, 300)));
p.on('pageerror', (e) => ok('Ausnahme', false, e.message));
const g = (f, a) => p.evaluate(f, a);
const sim = (s) => g((x) => __game.sim(x), s);
const st = () => g(() => ({ steer: __game.kart.steer, u: __game.kart.where.u, s: __game.kart.where.s, v: __game.kart.speed, drift: __game.kart.drifting, state: __game.state, parts: __game.model.partsLeft }));
const shot = (n) => p.screenshot({ path: `shots/${kind}-${n}.png` });
await p.goto(url);
await p.waitForSelector('[data-state=menu]', { timeout: 60000 });
await p.waitForTimeout(500);
let r;
const press = (q) => (kind === 'desktop' ? p.click(q) : p.tap(q));
const money = () => g(() => __game.game.data.money);
if (part === 'rennen') {
// Rennen gegen fünf Gegner
await shot('menu');
await press('#bRace'); await p.waitForSelector('[data-state=tracks]'); await p.waitForTimeout(150); await shot('strecken');
ok('Drei Strecken zur Wahl', (await p.locator('#cards button').count()) === 3);
await press('[data-track=hen]'); await p.waitForSelector('[data-state=count]'); await sim(1.6); await shot('countdown'); await sim(2.6);
r = await g(() => ({ n: __game.race.racers.length, place: __game.race.player.place, state: __game.state, v: __game.race.racers.map((x) => +x.kart.speed.toFixed(1)) }));
const asp = await g(() => Math.abs(__game.ses.cam.aspect - innerWidth / innerHeight));
ok('Bild unverzerrt', asp < 0.01, asp.toFixed(3));
ok('Rennen läuft mit 6 Kisten', r.state === 'race' && r.n === 6 && r.v.every((v) => v > 1), JSON.stringify(r));
await g(() => { const { race } = __game; race.racers.forEach((x, i) => x.kart.placeAt(1405 + i * 6, i % 2 ? 3 : -3, 20)); });
await sim(4.5); await p.waitForTimeout(300);
r = await g(() => ({ state: __game.state, rows: document.querySelectorAll('#ranks li').length, title: document.getElementById('doneTitle').textContent }));
ok('Ergebnistafel mit 6 Plätzen', r.state === 'done' && r.rows === 6, JSON.stringify(r)); await shot('ergebnis');
ok('Preisgeld gutgeschrieben', (await money()) > 60, `${await money()} Taler`);
// Werkstatt: kaufen, montieren, Wirkung
await g(() => __game.game.earn(1000));
await press('#bShop'); await p.waitForSelector('[data-state=garage]'); await sim(0.6); await p.waitForTimeout(200); await shot('werkstatt');
const m0 = await money();
await press('[data-part=wanne]'); await sim(0.3);
await press('[data-slot=extra]'); await press('[data-part=foam]'); await press('[data-part=sail]'); await sim(0.9); await p.waitForTimeout(200); await shot('werkstatt-segel');
await press('[data-part=foam]');
await press('[data-slot=wheels]'); await press('[data-part=fat]'); await sim(0.8); await shot('werkstatt-raeder');
r = await g(() => ({ m: __game.kart.mass, x: __game.kart.extra, off: __game.kart.offroad, b: __game.game.data.build }));
ok('Teile gekauft und wirksam', r.m > 220 && r.x === 'foam' && r.off > 0 && (await money()) === m0 - 180 - 260 - 140 - 150, JSON.stringify(r));
await press('#garage .back'); await p.waitForSelector('[data-state=menu]');
await p.reload(); await p.waitForSelector('[data-state=menu]');
ok('Kauf gespeichert', await g(() => __game.kart.mass > 220 && __game.game.data.owned.includes('foam')));
}
if (part === 'cup') {
for (let i = 0; i < 3; i++) {
  if (i === 0) await press('#bCup'); else await press('#bCupNext');
  await p.waitForSelector('[data-state=count]', { timeout: 30000 }); await sim(4);
  if (i) { await g(() => __game.kart.placeAt(300, 0, 20)); await sim(0.8); await shot(`cup${i + 1}`); }
  await g(() => { const { race, track } = __game; race.racers.forEach((x, j) => x.kart.placeAt(track.def.finishS - 20 - j * 6, j % 2 ? 3 : -3, 20)); });
  await sim(4.5); r = await g(() => ({ st: __game.state, place: __game.race.player.place, id: __game.track.def.id }));
  ok(`Cup-Lauf ${i + 1} auf ${r.id}`, r.st === 'done');
  await press('#bNext'); await p.waitForSelector('[data-state=cup]'); await p.waitForTimeout(150);
}
await shot('cup-ende');
r = await g(() => ({ t: document.getElementById('cupTitle').textContent, rows: document.querySelectorAll('#cupRanks li').length, cup: __game.game.data.cup }));
ok('Cup abgerechnet', r.rows === 6 && r.cup === null && /Cup/.test(r.t), JSON.stringify(r));
await press('#bCupMenu'); await p.waitForSelector('[data-state=menu]');
}
if (part === 'fahren') {
await g(() => { const { game } = __game; game.earn(1000); game.data.owned.push('foam'); game.data.build.extra = 'foam'; game.write(); });
await p.reload(); await p.waitForSelector('[data-state=menu]');
await press('#bTime'); await p.waitForSelector('[data-state=tracks]'); await press('[data-track=test]'); await p.waitForSelector('[data-state=count]'); await sim(2.5);
const partsAll = (await st()).parts;
ok('Start', (await st()).state === 'race');
await g(() => __game.kart.placeAt(30, 0, 15));

if (kind === 'desktop') {
  await p.keyboard.down('ArrowUp'); await sim(0.2); await p.keyboard.up('ArrowUp');
  ok('Feuerlöscher per Pfeil hoch', await g(() => __game.kart.shots === 2 && __game.kart.foamTime > 0)); await shot('schaum');
  await g(() => __game.kart.placeAt(30, 0, 15));
  await p.keyboard.down('ArrowRight'); await sim(0.4); let s = await st();
  ok('Pfeil rechts lenkt rechts', s.steer > 0.7 && s.u < -0.05, JSON.stringify(s));
  await p.keyboard.down('Space'); await sim(0.3); s = await st(); ok('Drift per Leertaste', s.drift === -1);
  await p.keyboard.up('Space'); await p.keyboard.up('ArrowRight'); await sim(0.4);
  const v0 = (await st()).v; await p.keyboard.down('ArrowDown'); await sim(0.5); s = await st();
  ok('Bremse', s.v < v0 - 3, `${v0.toFixed(1)} -> ${s.v.toFixed(1)}`); await p.keyboard.up('ArrowDown');
  // Crash in einen Baum
  await g(() => { const { kart, track } = __game; const t = track.pines[0]; void t; kart.placeAt(290, 2.6, 24); });
  await sim(0.75); await shot('crash'); s = await st(); ok('Crash verliert Teile', s.parts < partsAll, `noch ${s.parts}`);
  await p.keyboard.press('KeyT'); await p.waitForTimeout(400); await shot('tuning');
  await p.locator('#s-steerG').fill('80');
  ok('Regler wirkt', await g(() => __game.kart.tune.steerG > 25)); await p.keyboard.press('KeyT');
  await p.reload(); await p.waitForSelector('[data-state=menu]');
  ok('Regler bleibt gespeichert', await g(() => __game.kart.tune.steerG > 25));
  await g(() => __game.play('time', 'test')); await p.waitForSelector('[data-state=count]'); await sim(2.5); await g(() => __game.kart.placeAt(1070, 0, 18)); await sim(2);
  ok('Ziel', (await st()).state === 'done'); await p.waitForTimeout(700); await shot('ziel');
  ok('Bestzeit gespeichert', await g(() => !!localStorage.getItem('seifenkisten:tt:test')));
  ok('Geist gespeichert', await g(() => !!localStorage.getItem('seifenkisten:ghost:test')));
  await p.keyboard.press('Enter'); await p.waitForTimeout(100); ok('Nochmal', (await st()).state === 'count' && (await st()).parts === partsAll);
} else {
  const cdp = await ctx.newCDPSession(p), { width: W, height: H } = p.viewportSize();
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const bb = await p.locator('#tDrift').boundingBox(), D = [bb.x + bb.width / 2, bb.y + bb.height / 2, 2], x = W * 0.2, y = H * 0.75;
  await touch('touchStart', [[x, y, 1]]); await touch('touchMove', [[x - 70, y, 1]]); await sim(0.4);
  let s = await st(); ok('Daumen links lenkt links', s.steer < -0.6 && s.u > 0.05, JSON.stringify(s));
  await touch('touchStart', [[x - 70, y, 1], D]); await sim(0.45); s = await st();
  ok('Zwei Finger: Lenken + Drift', s.drift === 1 && s.steer < -0.6, JSON.stringify(s)); await shot('drift');
  await touch('touchEnd', [D]); await sim(0.2); s = await st();
  ok('Drift losgelassen, Lenkung bleibt', s.drift === 0 && s.steer < -0.6, JSON.stringify(s));
  await touch('touchEnd', []); await sim(0.5); s = await st(); ok('Loslassen stellt gerade', Math.abs(s.steer) < 0.05);
  const n0 = await g(() => __game.kart.shots); await p.tap('#tExtra', { noWaitAfter: true }); void n0;
  const eb = await p.locator('#tExtra').boundingBox(); await touch('touchStart', [[eb.x + 30, eb.y + 30, 5]]); await sim(0.1); await touch('touchEnd', []);
  ok('Extra-Knopf zündet', await g((n) => __game.kart.shots === n - 1, n0));
  const inside = await p.evaluate(() => [...document.querySelectorAll('nav button,#touch button:not([hidden]),.clock,.speed')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  ok('Bedienung ganz im Bild', inside);
  await p.tap('#bTune'); await p.waitForTimeout(200); await shot('tuning');
}
}
if (part === 'geist') {
  // zwei ganze Zeitfahrten vom Testfahrer; beim zweiten Mal fährt der Geist mit
  const u = new URL(url); await p.goto(`${u.origin}/?debug&auto&test`); await p.waitForSelector('[data-state=count]', { timeout: 60000 });
  for (let i = 0; i < 14 && (await g(() => __game.state)) !== 'done'; i++) await sim(5);
  const t1 = await g(() => __game.race.player.time); ok('Erste Fahrt im Ziel', t1 > 30, `${t1?.toFixed(2)} s`);
  await p.reload(); await p.waitForSelector('[data-state=count]', { timeout: 60000 });
  await sim(2.6 + 8); await g(() => { const { kart, ses } = __game, w = kart.where; kart.placeAt(w.s - 7, w.u, kart.speed); void ses; }); await sim(0.5);
  const v = await g(() => { const { ghostView: x, ghost } = __game.ses; return { da: !!x?.visible, abstand: x ? +x.position.distanceTo(__game.kart.pos).toFixed(1) : -1, zeit: ghost?.time }; });
  ok('Geist fährt voraus', v.da && v.abstand > 3 && v.abstand < 16 && Math.abs(v.zeit - t1) < 0.01, JSON.stringify(v)); await shot('geist');
}
if (part === 'ton') {
  const lv = await g(async () => {
    const out = {};
    const run = async (name, f, sec = 1.5) => {
      const c = new OfflineAudioContext(1, 22050 * sec, 22050), s = new __game.Sound();
      s.build(c); f(s); const d = (await c.startRendering()).getChannelData(0);
      let peak = 0, sum = 0; for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
      out[name] = [+peak.toFixed(2), +Math.sqrt(sum / d.length).toFixed(3)];
    };
    for (const id of ['farm', 'canyon', 'snow', 'garage']) await run(id, (s) => { s.playSong(id); s.pump(6); }, 6);
    const k = { speed: 25, slip: 6, grounded: true, sailing: false, draft: 0, where: { onRoad: true } };
    await run('fahren', (s) => s.drive(k));
    for (const [n, f] of Object.entries({ crash: (s) => s.crash(10), landen: (s) => s.land(12), schub: (s) => s.boost(2), schaum: (s) => s.foam(), huhn: (s) => s.cluck(1), los: (s) => s.beep(true), sieg: (s) => s.finish(1), taler: (s) => s.coin(2), hammer: (s) => s.hammer() })) await run(n, f);
    return out;
  });
  console.log('Pegel [Spitze, Mittel]', JSON.stringify(lv));
  ok('Alle Klänge hörbar, nichts übersteuert', Object.values(lv).every(([p, r]) => p > 0.03 && p <= 1.0 && r > 0.001));
}
await b.close();
console.log(bad ? `${bad} Fehler` : 'alles ok');
process.exit(bad ? 1 : 0);
