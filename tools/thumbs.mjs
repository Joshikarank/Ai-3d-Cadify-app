// Home-page thumbnails: node tools/thumbs.mjs [baseUrl]  (dev server must be running) -> public/thumbs/*.jpg
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:5173';
const pages = { housing: '/housing.html', assy: '/assy.html', mold: '/mold.html' };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
for (const [name, path] of Object.entries(pages)) {
  await p.goto(base + path);
  await p.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  await p.addStyleTag({ content: '.panel,#topnav,.lbl{display:none!important}' });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `public/thumbs/${name}.jpg`, type: 'jpeg', quality: 82 });
  console.log('wrote', name);
}
await b.close();
