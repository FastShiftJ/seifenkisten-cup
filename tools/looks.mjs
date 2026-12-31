// Ansichten einer Strecke: node tools/looks.mjs hen|canyon|snow s1,s2,… [Teile frame,wheels,steer,extra]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , id, list, parts] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 600 } });
p.on('pageerror', (e) => console.log('Ausnahme', e.message));
await p.goto('http://localhost:4173/?debug'); await p.waitForSelector('[data-state=menu]', { timeout: 60000 });
if (parts) await p.evaluate((x) => { const d = __game.game.data; ['frame', 'wheels', 'steer', 'extra'].forEach((k, i) => { d.build[k] = x[i]; d.owned.push(x[i]); }); __game.game.write(); }, parts.split(','));
if (parts) { await p.reload(); await p.waitForSelector('[data-state=menu]', { timeout: 60000 }); }
await p.evaluate((x) => __game.play('race', x), id); await p.waitForSelector('[data-state=count]', { timeout: 60000 });
await p.evaluate(() => __game.sim(3.8));
for (const s of list.split(',')) {
  await p.evaluate((x) => { const { race, kart, sim } = __game; race.racers.forEach((r, i) => r.kart.placeAt(x + (i ? 4 + i * 6 : 0), i % 2 ? 2.5 : -2, 20)); void kart; sim(0.7); }, +s);
  if (parts?.endsWith('sail')) { await p.keyboard.down('ArrowUp'); await p.evaluate(() => __game.sim(0.4)); }
  await p.screenshot({ path: `shots/look-${id}-${s}.png` });
}
console.log(id, JSON.stringify(await p.evaluate(() => ({ dreiecke: __game.renderer.info.render.triangles, aufrufe: __game.renderer.info.render.calls }))));
await b.close();
