// Screenshots aus dem echten Spiel: node tools/shots.mjs [Port]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] ?? 4173;
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('KONSOLE', m.text().slice(0, 600)));
p.on('pageerror', (e) => console.log('FEHLER', e.message));
await p.goto(`http://localhost:${port}/?debug`);
await p.waitForSelector('[data-state=menu]', { timeout: 60000 });
await p.waitForTimeout(1500);
await p.screenshot({ path: 'shots/00-menu.png' });
await p.goto(`http://localhost:${port}/?debug&auto`);
await p.waitForSelector('[data-state=count]', { timeout: 60000 });
const at = [[2, 'count'], [3.5, 'start'], [9, 'kurve'], [4, 'ballen'], [3, 'drift'], [1.2, 'drift2'], [1, 'drift3'], [3.2, 'sprung'], [0.5, 'sprung2'], [4, 'c'], [8, 'd'], [9, 'e'], [3.4, 'f'], [0.6, 'g'], [4, 'h'], [6, 'ziel']];
let i = 1;
for (const [s, n] of at) {
  await p.evaluate((x) => { __game.sim(x); __game.setPaused(true); document.getElementById('ui').classList.remove('paused'); }, s);
  const inf = await p.evaluate(() => ({ s: +__game.kart.where.s.toFixed(0), u: +__game.kart.where.u.toFixed(1), v: +__game.kart.speed.toFixed(1), state: __game.state, t: +__game.time.toFixed(1), calls: __game.renderer.info.render.calls, tris: __game.renderer.info.render.triangles }));
  await p.screenshot({ path: `shots/${String(i++).padStart(2, '0')}-${n}.png` });
  console.log(n, JSON.stringify(inf));
  await p.evaluate(() => __game.setPaused(false));
}
await b.close();
