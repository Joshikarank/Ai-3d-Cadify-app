import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
await p.goto('http://localhost:5173/assy.html'); await p.waitForFunction(() => window.__ready, null, { timeout: 90000 });
const pts = JSON.parse(process.argv[3] || '[[750,475],[732,355],[760,215],[960,300],[860,700],[640,470]]');
await p.evaluate((v) => window.__app.setView(v), process.argv[2] || 'front'); await p.waitForTimeout(800);
for (const [x, y] of pts) {
  await p.mouse.move(x, y); await p.waitForTimeout(400); await p.mouse.move(x + 1, y); await p.waitForTimeout(400);
  console.log(`(${x},${y}) →`, (await p.textContent('#tip')).replace(/\s+/g, ' ').slice(0, 260));
}
await p.screenshot({ path: 'notes/38.018.40/shots/hover.png' });
await b.close();
