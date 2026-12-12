// node tools/shots_compare.mjs <outdir> [base] : fixed-view screenshots of every viewer for before/after pixel comparison
import { chromium } from 'playwright';
const out = process.argv[2], base = process.argv[3] || 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)));
const ready = () => p.waitForFunction(() => window.__ready, null, { timeout: 180000 });
const t0 = () => Date.now();
const hide = () => p.addStyleTag({ content: '.panel,#topnav{display:none!important}' });
let t = t0(); await p.goto(base + '/housing.html'); await ready(); console.log('housing ready ms', Date.now() - t); await hide(); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/housing.png` });
t = t0(); await p.goto(base + '/assy.html'); await ready(); console.log('assy ready ms', Date.now() - t); await hide(); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/assy.png` });
t = t0(); await p.goto(base + '/mold.html'); await ready(); await p.waitForFunction(() => document.querySelector('#loading').style.display === 'none'); console.log('mold ready ms', Date.now() - t);
await hide(); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/mold.png` });
// sim: wait for data, show it at a fixed time in risk + anim modes
await p.waitForFunction(() => !document.querySelector('#simBtn').disabled, null, { timeout: 180000 });
await p.evaluate(() => { document.querySelector('#simBtn').click(); const s = document.querySelector('#simT'); s.value = 300; s.oninput({ target: s }); });
await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/mold_sim.png` });
await p.evaluate(() => { document.querySelector('[data-proc=machined]').click(); });
await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/mold_machined.png` });
await p.evaluate(() => document.querySelector('[data-part=impeller]').click());
await p.waitForFunction(() => document.querySelector('#loading').style.display === 'none'); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/impeller.png` });
console.log('errors:', errs); await b.close();
