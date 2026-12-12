// Screenshots of the assembly viewer: node tools/shots_assy.mjs view:explode:sec:pos[:ghost] ...
import { chromium } from 'playwright';
const views = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:5173/assy.html'); await p.waitForFunction(() => window.__ready, null, { timeout: 90000 });
for (const v of views) {
  const [name, ex, sec, pos, ghost] = v.split(':');
  await p.evaluate(([name, ex, sec, pos, ghost]) => {
    const A = window.__app; A.setView(name);
    document.querySelector('#explode').value = ex || 0; A.applyExplode();
    document.querySelector('#secAxis').value = sec || ''; document.querySelector('#secPos').value = pos || 0; A.applyClip();
    if (!!ghost !== A.state.ghost) document.querySelector('#ghost').click();
    document.querySelector('#left').style.display = 'none'; document.querySelector('#right').style.display = 'none';
  }, [name, ex, sec, pos, ghost]);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `notes/38.018.40/shots/${v.replace(/[:.]/g, '_')}.png` });
}
console.log('errors:', errs);
await b.close();
