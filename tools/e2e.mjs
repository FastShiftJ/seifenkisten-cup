// Echte Bedienung prüfen: node tools/e2e.mjs desktop|ipad|phone [URL]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
const [, , kind = 'desktop', url = 'http://localhost:4173/?debug'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctxOpt = kind === 'ipad' ? { ...devices['iPad Pro 11 landscape'] } : kind === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 720 } };
delete ctxOpt.defaultBrowserType;
if (kind !== 'desktop') ctxOpt.deviceScaleFactor = 1;
const ctx = await b.newContext(ctxOpt), p = await ctx.newPage();
let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FEHL'} [${kind}] ${n} ${x}`); };
p.on('console', (m) => m.type() === 'error' && ok('Konsole', false, m.text().slice(0, 300)));
p.on('pageerror', (e) => ok('Ausnahme', false, e.message));
const g = (f, a) => p.evaluate(f, a);
const sim = (s) => g((x) => __game.sim(x), s);
const st = () => g(() => ({ steer: __game.kart.steer, u: __game.kart.where.u, s: __game.kart.where.s, v: __game.kart.speed, drift: __game.kart.drifting, state: __game.state, parts: __game.model.partsLeft }));
const shot = (n) => p.screenshot({ path: `shots/${kind}-${n}.png` });
await p.goto(url);
await p.waitForSelector('[data-state=menu]', { timeout: 60000 });
await p.waitForTimeout(500);
await shot('menu');
const press = (q) => (kind === 'desktop' ? p.click(q) : p.tap(q));
// 1) Rennen gegen fünf Gegner
await press('#bStart'); await sim(1.6); await shot('countdown'); await sim(2.6);
let r = await g(() => ({ n: __game.race.racers.length, place: __game.race.player.place, state: __game.state, v: __game.race.racers.map((x) => +x.kart.speed.toFixed(1)) }));
const asp = await g(() => Math.abs(__game.ses.cam.aspect - innerWidth / innerHeight));
ok('Bild unverzerrt', asp < 0.01, asp.toFixed(3));
ok('Rennen läuft mit 6 Kisten', r.state === 'race' && r.n === 6 && r.v.every((v) => v > 1), JSON.stringify(r));
await g(() => { const { race } = __game; race.racers.forEach((x, i) => x.kart.placeAt(1405 + i * 6, i % 2 ? 3 : -3, 20)); });
await sim(4.5); await p.waitForTimeout(300);
r = await g(() => ({ state: __game.state, rows: document.querySelectorAll('#ranks li').length, title: document.getElementById('doneTitle').textContent }));
ok('Ergebnistafel mit 6 Plätzen', r.state === 'done' && r.rows === 6, JSON.stringify(r)); await shot('ergebnis');
await press('#bMenu2'); await p.waitForSelector('[data-state=menu]');
// 2) Teststrecke
await press('#bTest'); await p.waitForSelector('[data-state=count]'); await sim(2.5);
ok('Start', (await st()).state === 'race');
await g(() => __game.kart.placeAt(30, 0, 15));

if (kind === 'desktop') {
  await p.keyboard.down('ArrowRight'); await sim(0.4); let s = await st();
  ok('Pfeil rechts lenkt rechts', s.steer > 0.7 && s.u < -0.05, JSON.stringify(s));
  await p.keyboard.down('Space'); await sim(0.3); s = await st(); ok('Drift per Leertaste', s.drift === -1);
  await p.keyboard.up('Space'); await p.keyboard.up('ArrowRight'); await sim(0.4);
  const v0 = (await st()).v; await p.keyboard.down('ArrowDown'); await sim(0.5); s = await st();
  ok('Bremse', s.v < v0 - 3, `${v0.toFixed(1)} -> ${s.v.toFixed(1)}`); await p.keyboard.up('ArrowDown');
  // Crash in einen Baum
  await g(() => { const { kart, track } = __game; const t = track.pines[0]; void t; kart.placeAt(290, 2.6, 24); });
  await sim(0.75); await shot('crash'); s = await st(); ok('Crash verliert Teile', s.parts < 6, `noch ${s.parts}`);
  await p.keyboard.press('KeyT'); await p.waitForTimeout(400); await shot('tuning');
  await p.locator('#s-steerG').fill('80');
  ok('Regler wirkt', await g(() => __game.kart.tune.steerG > 25)); await p.keyboard.press('KeyT');
  await p.reload(); await p.waitForSelector('[data-state=menu]');
  ok('Regler bleibt gespeichert', await g(() => __game.kart.tune.steerG > 25));
  await p.click('#bTest'); await p.waitForSelector('[data-state=count]'); await sim(2.5); await g(() => __game.kart.placeAt(1070, 0, 18)); await sim(2);
  ok('Ziel', (await st()).state === 'done'); await p.waitForTimeout(700); await shot('ziel');
  ok('Bestzeit gespeichert', await g(() => !!localStorage.getItem('seifenkisten:best:test')));
  await p.keyboard.press('Enter'); await p.waitForTimeout(100); ok('Nochmal', (await st()).state === 'count' && (await st()).parts === 6);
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
  const inside = await p.evaluate(() => [...document.querySelectorAll('nav button,#touch button,.clock,.speed')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  ok('Bedienung ganz im Bild', inside);
  await p.tap('#bTune'); await p.waitForTimeout(200); await shot('tuning');
}
await b.close();
console.log(bad ? `${bad} Fehler` : 'alles ok');
process.exit(bad ? 1 : 0);
