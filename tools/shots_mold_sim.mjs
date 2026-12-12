// Screenshots of the pour-simulation playback: node tools/shots_mold_sim.mjs <outdir> <part> t1 t2 ... [mode:freeze|tfill|risk] [proc:shake|fettle|machined]
import { chromium } from 'playwright';
const [out, part, ...steps] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:5173/mold.html'); await p.waitForFunction(() => window.__ready, null, { timeout: 120000 });
if (part === 'impeller') { await p.click('[data-part=impeller]'); await p.waitForFunction(() => document.querySelector('#loading').style.display === 'none'); }
await p.click('#simBtn');
for (const s of steps) {
  if (s.startsWith('mode:')) { await p.selectOption('#simMode', s.slice(5)); }
  else if (s.startsWith('proc:')) { await p.click(`[data-proc=${s.slice(5)}]`); }
  else if (s.startsWith('sec:')) { await p.selectOption('#secAxis', s.slice(4)); }
  else { await p.evaluate((t) => { const r = document.querySelector('#simT'); r.value = t; r.oninput({ target: r }); }, s); }
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${part}_${s.replace(/[:.]/g, '_')}.png` });
}
console.log('errors:', errs);
await b.close();
