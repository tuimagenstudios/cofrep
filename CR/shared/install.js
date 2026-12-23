// Instalador de las apps: anketa del cliente y panel (CR), equipo (/Coffeerepublic/) y reseñas (/AutomatizarCR/).
// Equipo y reseñas importan este archivo: no moverlo, y si cambia el ?v=, cambiarlo también allá.
// El navegador decide: si ofrece su propio diálogo, se usa; si no, se explica cómo hacerlo.
const LAST = 'tg-last-visit';

// none: ya instalada · prompt: diálogo del navegador · chrome: abrir en Chrome (WhatsApp, Telegram, otros navegadores)
// menu y desktop: explicar el menú de Chrome/Edge · ios: Compartir de Safari · ios-app: primero abrir en Safari
export function installPlan({ ua = '', standalone = false, prompt = false, touch = 0 } = {}) {
  if (standalone) return 'none';
  if (prompt) return 'prompt';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (ios) return /Safari\/|CriOS|EdgiOS|FxiOS/.test(ua) ? 'ios' : 'ios-app';
  if (/Android/.test(ua) && (/; wv\)/.test(ua) || !/Chrome\//.test(ua) || /YaBrowser|SamsungBrowser|OPR\/|EdgA|Firefox|MiuiBrowser|HuaweiBrowser/.test(ua))) return 'chrome';
  return /Android/.test(ua) ? 'menu' : 'desktop';
}

export function chromeIntent(href) {
  const u = new URL(href);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.slice(0, -1)};package=com.android.chrome;end`;
}

// El ícono instalado abre /CR/?app=visit: usa la última visita que se abrió bien en este aparato.
export function visitToken(search, store) {
  const q = new URLSearchParams(search);
  if (q.get('t')) return q.get('t');
  if (q.get('app') !== 'visit') return null;
  try { return store.getItem(LAST) || null; } catch { return null; }
}
export function rememberVisit(token, store) {
  try { store.setItem(LAST, token); } catch { /* sin almacenamiento */ }
}

let deferred = null;
let onChange = () => {};
let started = false;
export const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const currentPlan = () => installPlan({ ua: navigator.userAgent, standalone: isStandalone(), prompt: !!deferred, touch: navigator.maxTouchPoints });

function listen(changed) {
  onChange = changed;
  if (started) return;
  started = true;
  // Las páginas que cargan este archivo tarde guardan antes el aviso del navegador en window.crInstall.
  deferred = window.crInstall || null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; onChange(); });
  addEventListener('appinstalled', () => { deferred = null; window.crInstall = null; onChange(true); });
}

// manifest, ícono y nombre se ponen al confirmar el acceso: la página 404 no debe anunciar una app.
// iosManifest: en iPhone, abrir siempre la dirección del manifest (panel) y no la que está abierta (visita).
export function enableInstall({ manifest, appleIcon, title, changed = () => {}, iosManifest = false }) {
  listen(changed);
  const head = (tag, attrs) => { const el = document.createElement(tag); Object.assign(el, attrs); document.head.append(el); };
  head('meta', { name: 'apple-mobile-web-app-title', content: title });
  head('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', appleIcon);
  // En iPhone el ícono guarda la dirección abierta, con su visita: allí la app instalada no comparte datos con Safari
  // y un manifest con start_url le haría perder el enlace.
  if (iosManifest || (!currentPlan().startsWith('ios') && currentPlan() !== 'none')) head('link', { rel: 'manifest', href: manifest });
}

// Franja «Установить» arriba de la página (equipo y reseñas). key: nombre para recordar que se cerró o se instaló.
// link: dirección que se abre en Chrome desde WhatsApp o Telegram.
export function mountInstallBar({ key, name, icon, link = location.href, before }) {
  const saved = `cr-install:${key}`;
  let hidden = false;
  try { hidden = Number(localStorage.getItem(saved)) > Date.now(); } catch { /* sin almacenamiento */ }
  const hide = (days) => { try { localStorage.setItem(saved, String(Date.now() + days * 864e5)); } catch { /* sin almacenamiento */ } document.getElementById('cr-install')?.remove(); };
  listen((installed) => { if (installed) hide(3650); });
  if (hidden || currentPlan() === 'none' || document.getElementById('cr-install')) return;
  addStyle();
  const bar = document.createElement('div');
  bar.id = 'cr-install';
  bar.innerHTML = '<img alt=""><p><b></b><small>Значок на экран</small></p><button type="button" class="cr-go">Установить</button><button type="button" class="cr-x" aria-label="Закрыть">×</button>';
  bar.querySelector('img').src = icon;
  bar.querySelector('b').textContent = name;
  bar.querySelector('.cr-go').addEventListener('click', () => install(link));
  bar.querySelector('.cr-x').addEventListener('click', () => hide(14));
  before.before(bar);
}

const STEPS = {
  menu: ['Откройте меню браузера ⋮ вверху справа.', 'Выберите «Установить приложение» или «Добавить на главный экран».', 'Подтвердите — значок появится на экране.'],
  desktop: ['Откройте эту страницу в Chrome или Edge.', 'Нажмите значок установки справа в адресной строке или меню → «Установить приложение».', 'Подтвердите — значок появится на рабочем столе.'],
  ios: ['Нажмите «Поделиться» — квадрат со стрелкой вверх.', 'Выберите «На экран „Домой“».', 'Нажмите «Добавить» — значок появится на экране.'],
  'ios-app': ['Откройте эту ссылку в Safari: меню ⋯ или значок компаса → «Открыть в Safari».', 'В Safari нажмите «Поделиться» — квадрат со стрелкой вверх.', 'Выберите «На экран „Домой“» и нажмите «Добавить».'],
  chrome: ['Если Chrome не открылся сам, нажмите «Скопировать ссылку».', 'Откройте Chrome и вставьте ссылку в адресную строку.', 'Нажмите «Установить» ещё раз.'],
};

export async function install(link = location.href) {
  const plan = currentPlan();
  if (plan === 'none') return;
  if (plan === 'prompt') {
    const ev = deferred; deferred = null; window.crInstall = null;
    await ev.prompt().catch(() => {});
    await ev.userChoice?.catch(() => {});
    return onChange();
  }
  if (plan === 'chrome') {
    location.href = chromeIntent(new URL(link, location.href).href);
    // Algunas apps no dejan pasar a Chrome: si seguimos acá, se explica cómo hacerlo.
    await new Promise((r) => setTimeout(r, 1800));
    if (document.visibilityState !== 'visible') return;
  }
  guide(plan, new URL(link, location.href).href);
}

function guide(plan, link) {
  addStyle();
  const copy = plan === 'chrome' || plan === 'ios-app';
  const d = document.createElement('dialog');
  d.className = 'cr-guide';
  d.innerHTML = `<h2>Значок на экран</h2><ol>${STEPS[plan].map((s) => `<li>${s}</li>`).join('')}</ol>${copy ? '<button type="button" class="cr-copy">Скопировать ссылку</button>' : ''}<button type="button" class="cr-ok">Понятно</button>`;
  d.querySelector('.cr-copy')?.addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(link); e.target.textContent = 'Скопировано'; } catch { prompt('Скопируйте ссылку:', link); }
  });
  d.querySelector('.cr-ok').addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

function addStyle() {
  if (document.getElementById('cr-install-css')) return;
  const st = document.createElement('style');
  st.id = 'cr-install-css';
  st.textContent = `#cr-install{display:flex;align-items:center;gap:12px;box-sizing:border-box;width:100%;padding:10px 14px;background:#E5F5EC;color:#123E3C;border-bottom:1px solid #4E928F55;font:14px/1.35 system-ui,sans-serif;text-align:left;position:relative;z-index:3}
#cr-install img{width:42px;height:42px;border-radius:11px;flex:none}#cr-install p{flex:1;min-width:0;margin:0;color:inherit}#cr-install b{display:block;font-size:14px;color:inherit}#cr-install small{display:block;font-size:12px;color:#3d6563}
#cr-install button,.cr-guide button{font:600 14px/1 system-ui,sans-serif;border:0;cursor:pointer;margin:0;min-height:44px}#cr-install .cr-go{padding:0 16px;border-radius:999px;background:#2f6f6c;color:#fff;flex:none}#cr-install .cr-x{width:36px;padding:0;background:none;color:#123E3C;font-size:22px;flex:none}
.cr-guide{box-sizing:border-box;width:min(92vw,380px);margin:auto;border:0;border-radius:22px;padding:22px;background:#FFFAF2;color:#123E3C;font:15px/1.5 system-ui,sans-serif;text-align:left}.cr-guide::backdrop{background:#123E3C99}.cr-guide h2{font-size:19px;margin:0 0 12px;color:inherit}.cr-guide ol{margin:0 0 18px;padding-left:20px}.cr-guide li+li{margin-top:8px}.cr-guide button{display:block;width:100%;border-radius:16px;background:#2f6f6c;color:#fff}.cr-guide .cr-copy{background:#fff;color:#123E3C;border:1.5px solid #4E928F;margin-bottom:10px}`;
  document.head.append(st);
}
