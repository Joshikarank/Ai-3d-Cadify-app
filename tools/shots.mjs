import { chromium } from 'playwright';
const views = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:5173/housing.html'); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
for (const v of views) {
  const [name, mode, sec, pos] = v.split(':');
  await p.evaluate(async ([name, mode, sec, pos]) => {
    const A = window.__app; if (A.state.mode !== mode) await A.loadMode(mode);
    A.setView(name); const s = document.querySelector('#secAxis'); s.value = sec || ''; document.querySelector('#secPos').value = pos || 0; A.applyClip();
    document.querySelector('#left').style.display = 'none'; document.querySelector('#right').style.display = 'none';
  }, [name, mode || 'machined', sec, pos]);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `ref/shot_${v.replace(/[:.]/g, '_')}.png` });
}
console.log('errors:', errs);
await b.close();
