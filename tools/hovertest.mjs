import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
await p.goto('http://localhost:5173/housing.html'); await p.waitForFunction(() => window.__ready);
await p.evaluate(() => window.__app.setView('rear')); await p.waitForTimeout(800);
for (const [x, y] of [[750, 470], [930, 470], [1060, 600], [700, 560], [1000, 330]]) {
  await p.mouse.move(x, y); await p.waitForTimeout(300);
  const t = await p.evaluate(() => document.querySelector('#tip').style.display === 'block' ? document.querySelector('#tip').innerText.replace(/\n+/g, ' | ') : '(none)');
  console.log(x, y, '->', t.slice(0, 260));
}
await p.screenshot({ path: 'ref/shot_hover.png' });
await b.close();
