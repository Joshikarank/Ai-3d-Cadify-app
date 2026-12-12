// Screenshots of the mould viewer: node tools/shots_mold.mjs  -> scratch dir given as argv[2]
import { chromium } from 'playwright';
const out = process.argv[2] || '.';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:5173/mold.html'); await p.waitForFunction(() => window.__ready, null, { timeout: 120000 });
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/body_default.png` });
await p.evaluate(() => { const s = document.querySelector('#secAxis'); s.value = ''; s.onchange(); const l = document.querySelector('#lift'); l.value = 0.6; l.oninput({ target: l }); });
await p.waitForTimeout(1000); await p.screenshot({ path: `${out}/body_open.png` });
await p.click('[data-part=impeller]'); await p.waitForFunction(() => document.querySelector('#loading').style.display === 'none');
await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/imp_default.png` });
console.log('errors:', errs);
await b.close();
