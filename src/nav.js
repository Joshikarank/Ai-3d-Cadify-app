// Top menu shared by all viewer pages: Home + one link per model, current page highlighted.
import { MODELS } from './models.js';

const css = `
#topnav { position:fixed; top:12px; left:50%; transform:translateX(-50%); z-index:20; display:flex; align-items:center; gap:2px;
  background:#171b21ee; border:1px solid #2a313a; border-radius:999px; padding:4px; backdrop-filter:blur(6px);
  font:13px/1.2 system-ui, Segoe UI, sans-serif; white-space:nowrap; }
#topnav a { color:#d9dee5; text-decoration:none; padding:6px 12px; border-radius:999px; }
#topnav a:hover { background:#25303c; }
#topnav a.on { background:#4fb3ff; color:#071019; }
#topnav .home { font-weight:700; letter-spacing:.02em; }
#topnav .sep { width:1px; height:18px; background:#2a313a; margin:0 3px; }
#topnav .tog { display:none; }
.credit-line { margin-top:14px; padding-top:10px; border-top:1px solid #2a313a; font-size:11px; color:#8b95a3; }
.credit-line a { color:#4fb3ff; text-decoration:none; }
.credit-line a:hover { text-decoration:underline; }
@media (max-width: 1320px) {
  #topnav { left:auto; right:12px; top:auto; bottom:12px; transform:none; flex-direction:column; align-items:stretch; border-radius:12px; }
  #topnav .tog { display:block; background:none; border:0; color:#d9dee5; font:inherit; padding:6px 12px; cursor:pointer; text-align:left; }
  #topnav:not(.open) a, #topnav:not(.open) .sep { display:none; }
  #topnav .sep { width:auto; height:1px; margin:3px 0; }
}`;

const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

const nav = document.createElement('nav');
nav.id = 'topnav';
nav.innerHTML =
  `<button class="tog" type="button">☰ Models</button>` +
  `<a class="home" href="/">2D to 3D CAD Converter</a><span class="sep"></span>` +
  MODELS.map((m) => {
    const on = here === m.href.replace(/\.html$/, '');
    return `<a href="${m.href}"${on ? ' class="on" aria-current="page"' : ''} title="${m.title} · ${m.drg}">${m.short}</a>`;
  }).join('');
nav.querySelector('.tog').onclick = () => nav.classList.toggle('open');
document.body.appendChild(nav);

// credit at the foot of each viewer's left panel
document.querySelector('#left')?.insertAdjacentHTML('beforeend',
  '<div class="credit-line">Made by Topup Technologies · <a href="https://topuptechnologies.com" target="_blank" rel="noopener">topuptechnologies.com</a></div>');
