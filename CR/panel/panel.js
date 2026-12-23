// Panel «Мнение гостя» — solo Андрей, Мария y Tuimagen Studio (tg_can_view). Todo el texto visible en ruso.
import { sb, esc, isNetworkError, fmtTime, fmtDate, fmtMoney, periodText } from '../shared/sb.js?v=11';
import { PHOTO_BUCKET } from '../shared/config.js?v=4';
import { analyze } from '../shared/analysis.js?v=11';
import { computeFlags } from '../shared/flags.js?v=4';
import { showNotFound } from '../shared/notfound.js';
import { enableInstall, mountInstallBar, isStandalone } from '../shared/install.js?v=2';
import { showLogin } from '../shared/login.js?v=1';

const STATUS = { created: 'создан', in_progress: 'в процессе', review: 'на проверке', returned: 'на доработке', accepted: 'принят', rejected: 'отклонён' };
const ANS = { yes: 'Да', no: 'Нет' };
const ansLabel = (item, a) => (a ? (a.value === 'na' ? item.alt_label || 'другое' : ANS[a.value]) : '—');
// Seis etapas de la visita (igual que en el formulario del cliente). Se muestran plegadas:
// al tocar una etapa se ven sus preguntas, y al tocar una pregunta se abre su detalle.
const LINE = {
  cup: 'M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z M17 9h2a3 3 0 0 1 0 6h-2M7 3v2m6-2v2',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  food: 'M2 18h20M4 17a8 8 0 0 1 16 0M12 9V5m-2 0h4M5 21h14',
  star: 'M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M4 2v4M2 4h4',
  heart: 'M12 21L3 12C-2 4 7 0 12 7c5-7 14-3 9 5Z',
  pay: 'M3 5h18v14H3zM3 10h18M6 15h4',
  photo: 'M9 6l1.5-2h3L15 6h5v13H4V6zM12 9a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  task: 'M8 4h8l1 2h2v15H5V6h2l1-2zM8.5 11.5h7M8.5 15.5h5',
};
const line = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${LINE[k]}"/></svg>`;
const STAGES = [
  ['Встреча', 1, 3, 'cup'], ['Меню', 4, 7, 'book'], ['Заказ', 8, 13, 'food'],
  ['Чистота и уют', 14, 20, 'star'], ['Сервис и блюда', 21, 26, 'heart'], ['Завершение', 27, 30, 'pay'],
  ['Спецзадание', 31, 31, 'task'],
];
const qText = (i) => esc(i.text).replace('___', 'N');
// opts.stageRight(items) → texto a la derecha de la etapa; opts.right(i) → a la derecha de la pregunta;
// opts.body(i) → detalle al abrir la pregunta; opts.open → todo abierto (reporte para imprimir).
function stageCards(items, opts) {
  const open = opts.open ? ' open' : '';
  return `<div class="stages">${STAGES.map(([title, from, to, icon]) => {
    const its = items.filter((i) => i.item_no >= from && i.item_no <= to);
    if (!its.length) return '';
    return `<details class="stg"${open}><summary>${line(icon)}<span class="stg-t">${title}</span><em>${opts.stageRight(its)}</em><i class="chev"></i></summary>
      <div class="stg-body">${its.map((i) => `<details class="qd"${open}><summary><span class="qn">${i.item_no}</span><span class="qs">${qText(i)}${opts.note?.(i) || ''}</span>${opts.right(i)}</summary><div class="qd-body">${opts.body(i)}</div></details>`).join('')}</div>
    </details>`;
  }).join('')}</div>`;
}
const stagePct = (its) => {
  const yes = its.reduce((s, i) => s + i.yes, 0), all = its.reduce((s, i) => s + i.counted, 0);
  return all ? Math.round((yes * 1000) / all) / 10 : null;
};
const RULE = { comment: { optional: 'комментарий по желанию', on_no: 'комментарий обязателен при «Нет»' }, photo: { none: 'без фото', optional: 'фото по желанию', on_no: 'фото обязательно при «Нет»' } };
const NAV = [['', 'Мнение гостя'], ['visits', 'Визиты'], ['locations', 'Точки'], ['guests', 'Гости'], ['checklist', 'Чек-лист']];
const TEAM_APP = '/Coffeerepublic/';

let root;
let db = { items: [], locations: [], guests: [], visits: [], answers: [] };
const photoUrls = []; // fotos de la visita abierta
let filters = { location: 'all', period: '90' };

export async function startPanel(el) {
  root = el;
  root.innerHTML = '<p style="padding:32px;text-align:center">Загрузка…</p>'; // neutro: no dice qué hay acá
  // Sin sesión o fuera de la lista (Андрей, Мария, Tuimagen Studio): 404 genérico, la página «no existe».
  const { data: { session }, error: authErr } = await sb.auth.getSession();
  if (!session) {
    if (authErr && isNetworkError(authErr)) return loadFailed();
    // La dirección común sigue siendo 404; solo la app instalada o su enlace de instalación pide el código.
    if (!isStandalone() && new URLSearchParams(location.search).get('app') !== 'panel') return showNotFound(root);
    offerInstall();
    return showLogin(root, { title: 'Тайный гость', icon: 'shared/panel-icon-192.png', done: () => startPanel(root) });
  }
  const { data: ok, error } = await sb.rpc('tg_can_view');
  if (error && isNetworkError(error)) return loadFailed(); // sin conexión no es lo mismo que sin permiso
  if (error || ok !== true) return showNotFound(root);
  document.body.classList.add('panel-body');
  offerInstall();
  // Con acceso confirmado, un error de carga se explica en pantalla (antes caía al 404).
  try {
    await loadAll();
  } catch (err) {
    console.error(err);
    return loadFailed();
  }
  window.addEventListener('hashchange', () => { try { route(); } catch (err) { console.error(err); toast('Ошибка. Обновите страницу.'); } });
  route();
}

let installOffered = false;
function offerInstall() {
  if (installOffered) return;
  installOffered = true;
  enableInstall({ manifest: 'panel.webmanifest', appleIcon: 'shared/panel-icon-180.png', title: 'Тайный гость', iosManifest: true });
  mountInstallBar({ key: 'panel', name: 'Тайный гость', icon: 'shared/panel-icon-192.png', link: `${location.pathname}?app=panel`, before: root });
}

function loadFailed() {
  document.body.classList.add('panel-body');
  root.innerHTML = frame('', `<section class="box"><h3>Не удалось загрузить данные</h3><p class="p-sub">Проверьте интернет и попробуйте ещё раз.</p><div class="actions"><button class="pbtn main" id="p-retry">Повторить</button></div></section>`);
  document.getElementById('p-retry').addEventListener('click', () => location.reload());
}

async function loadAll() {
  const [items, locations, guests, visits] = await Promise.all([
    sb.from('tg_checklist_items').select('*').order('item_no'),
    sb.from('tg_locations').select('*').order('name'),
    sb.from('tg_guests').select('*').order('alias'),
    sb.from('tg_visits').select('*').order('created_at', { ascending: false }),
  ]);
  for (const r of [items, locations, guests, visits]) if (r.error) throw r.error;
  db = { ...db, items: items.data, locations: locations.data, guests: guests.data, visits: visits.data };
  const ids = db.visits.filter((v) => v.status === 'accepted').map((v) => v.id);
  db.answers = [];
  for (let i = 0; i < ids.length; i += 40) {
    const r = await sb.from('tg_answers').select('visit_id,item_no,value,comment').in('visit_id', ids.slice(i, i + 40));
    if (r.error) throw r.error;
    db.answers.push(...r.data);
  }
}

// ---------- utilidades ----------
const loc = (id) => db.locations.find((l) => l.id === id);
const guest = (id) => db.guests.find((g) => g.id === id);
// Имя пишет сам гость в анкете; у старых визитов — псевдоним из «Гости».
const guestName = (v) => (v.guest_name || '').trim() || guest(v.guest_id)?.alias || '';
// Preguntas de una visita: sin спецзадание, la 31 no se le hizo al cliente.
const itemsOf = (v, ans) => db.items.filter((i) => i.kind !== 'special' || v.special_task || ans.has(i.item_no));
// «5 / 6 «Да»» de una etapa: las respuestas «todo estaba bien» no cuentan.
const yesOf = (its, ans) => {
  const counted = its.filter((i) => !(i.na_neutral && ans.get(i.item_no)?.value === 'na'));
  return `${counted.filter((i) => ans.get(i.item_no)?.value === 'yes').length} / ${counted.length} «Да»`;
};
const pctTxt = (p) => (p == null ? '—' : `${String(p).replace('.', ',')}%`);
// Оценка в панели — процент по весу вопросов (вместо «из 10»).
const scoreBig = (p) => `${p == null ? '—' : String(p).replace('.', ',')}<span style="font-size:.5em;opacity:.75;white-space:nowrap"> / 100 %</span>`;
const barCls = (p) => (p == null ? '' : p < 60 ? 'low' : p < 85 ? 'mid' : '');
const guestLink = (token) => `${location.origin}${location.pathname}?t=${encodeURIComponent(token)}`;
const statusPill = (s) => `<span class="st ${s}">${STATUS[s] || s}</span>`;

function toast(text) {
  let el = document.querySelector('.p-toast');
  if (!el) { el = document.createElement('div'); el.className = 'p-toast'; document.body.appendChild(el); }
  el.textContent = text; el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2800);
}

function frame(active, body) {
  return `<div class="panel">
    <header class="p-bar">
      <img src="shared/logo-blanco.svg" alt="Кофе Репаблик">
      <nav>${NAV.map(([k, t]) => `<a href="#panel${k ? `/${k}` : ''}" class="${active === k ? 'on' : ''}">${t}</a>`).join('')}</nav>
      <a class="back" href="${TEAM_APP}">← Приложение команды</a>
    </header>
    <main class="p-main">${body}</main>
  </div>`;
}

function route() {
  const parts = location.hash.replace(/^#panel\/?/, '').split('/').filter(Boolean);
  const [view, id, sub] = parts;
  root.className = '';
  if (!view) return renderOverview();
  if (view === 'visits') return renderVisits(id === 'new');
  if (view === 'visit' && id && sub === 'report') return renderReport(id);
  if (view === 'visit' && id) return renderReview(id);
  if (view === 'locations') return renderLocations();
  if (view === 'guests') return renderGuests();
  if (view === 'checklist') return renderChecklist();
  location.hash = '#panel';
}

// ---------- Мнение гостя: análisis ----------
function filteredAccepted() {
  const since = filters.period === 'all' ? 0 : Date.now() - Number(filters.period) * 86400000;
  return db.visits.filter((v) => v.status === 'accepted'
    && (filters.location === 'all' || v.location_id === filters.location)
    && Date.parse(v.submitted_at || v.created_at) >= since);
}

function renderOverview() {
  const visits = filteredAccepted();
  const a = analyze(db.items, visits, db.answers);
  const prevSince = Date.now() - 2 * Number(filters.period) * 86400000;
  const prev = filters.period === 'all' ? [] : db.visits.filter((v) => v.status === 'accepted'
    && (filters.location === 'all' || v.location_id === filters.location)
    && Date.parse(v.submitted_at) >= prevSince && Date.parse(v.submitted_at) < Date.now() - Number(filters.period) * 86400000);
  const prevA = analyze(db.items, prev, db.answers);
  const delta = a.avgPct != null && prevA.avgPct != null ? Math.round((a.avgPct - prevA.avgPct) * 10) / 10 : null;
  const queue = db.visits.filter((v) => v.status === 'review');
  const noVisits = db.locations.filter((l) => l.active && !db.visits.some((v) => v.location_id === l.id && v.status === 'accepted'));

  // El ranking respeta el período elegido (y muestra todos los locales activos).
  const since = filters.period === 'all' ? 0 : Date.now() - Number(filters.period) * 86400000;
  const inPeriod = new Set(db.visits.filter((v) => v.status === 'accepted' && Date.parse(v.submitted_at || v.created_at) >= since).map((v) => v.id));
  const ranking = db.locations.filter((l) => l.active).map((l) => {
    const vs = db.visits.filter((v) => v.location_id === l.id && v.status === 'accepted' && inPeriod.has(v.id))
      .sort((x, y) => Date.parse(y.submitted_at) - Date.parse(x.submitted_at));
    const avg = vs.length ? vs.reduce((s, v) => s + Number(v.score_pct || 0), 0) / vs.length : null;
    return { l, avg, last: vs[0], prev: vs[1], n: vs.length };
  }).sort((x, y) => (y.avg ?? -1) - (x.avg ?? -1));

  const body = `
    <h1>Оценка по проверке тайного гостя</h1>
    <p class="p-sub">Оценка считается по весу вопросов, как в чек-листе.</p>
    <div class="p-filters">
      <select id="f-loc"><option value="all">Все точки</option>${db.locations.filter((l) => l.active).map((l) => `<option value="${l.id}" ${filters.location === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
      <select id="f-per">${[['30', '30 дней'], ['90', '90 дней'], ['365', 'Год'], ['all', 'Всё время']].map(([v, t]) => `<option value="${v}" ${filters.period === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
    </div>
    <div class="p-grid">
      <div class="stat hero"><small>Оценка гостей</small><b>${scoreBig(a.avgPct)}</b><em>по весу вопросов${delta != null ? ` · ${delta >= 0 ? '+' : ''}${String(delta).replace('.', ',')} п. к прошлому периоду` : ''}</em></div>
      <div class="stat"><small>Принятых визитов</small><b>${a.visits}</b><em>за выбранный период</em></div>
      <div class="stat"><small>Ждут проверки</small><b>${queue.length}</b><em style="color:#7A4E1C">${queue.length ? 'анкеты в очереди' : 'очередь пуста'}</em></div>
      <div class="stat"><small>Точки без визитов</small><b>${noVisits.length}</b><em style="color:${noVisits.length ? 'var(--bad-ink)' : ''}">${noVisits.map((l) => esc(l.name)).join(', ') || 'все проверены'}</em></div>
    </div>
    <div class="p-cols">
      <div>
        <section class="box">
          <h3>Что улучшить</h3>
          ${a.improve.length ? `<ul class="improve">${a.improve.slice(0, 8).map((i) => `
            <li><div class="top"><span class="pct">${pctTxt(i.pct)}</span><span>${String(i.item_no).padStart(2, '0')}. ${esc(i.text)}</span></div>
            ${i.comments.slice(0, 2).map((c) => `<blockquote>«${esc(c)}»</blockquote>`).join('')}</li>`).join('')}</ul>`
            : `<p class="empty">${a.visits ? 'Все вопросы на 100% — отлично!' : 'Пока нет принятых визитов за этот период.'}</p>`}
        </section>
      </div>
      <div>
        <section class="box">
          <h3>Рейтинг точек</h3>
          ${ranking.length ? `<table><tr><th>Точка</th><th>Оценка</th><th>Последний</th></tr>${ranking.map((r) => `
            <tr><td>${esc(r.l.name)}<div class="c">${r.n} виз.</div></td>
            <td>${r.avg == null ? '<span style="color:var(--bad-ink)">нет визитов</span>' : `<b>${pctTxt(Math.round(r.avg * 10) / 10)}</b>`}</td>
            <td>${r.last ? `${fmtDate(r.last.submitted_at)}${r.prev ? ` <span class="c">${Number(r.last.score_pct) >= Number(r.prev.score_pct) ? '▲' : '▼'}</span>` : ''}` : '—'}</td></tr>`).join('')}</table>`
            : `<p class="empty">Добавьте точки во вкладке «Точки».</p>`}
        </section>
        <section class="box">
          <h3>Очередь проверки</h3>
          ${queue.length ? `<table>${queue.map((v) => `<tr class="link" data-go="#panel/visit/${v.id}"><td>${esc(loc(v.location_id)?.name)}<div class="c">${esc(guestName(v) || 'без имени')} · ${fmtTime(v.submitted_at)}</div></td><td>${pctTxt(v.score_pct)}</td></tr>`).join('')}</table>` : '<p class="empty">Новых анкет нет.</p>'}
        </section>
        <section class="box">
          <h3>Сильные стороны</h3>
          ${a.strengths.length ? a.strengths.slice(0, 6).map((i) => `<div class="row"><span class="n">${i.item_no}</span><span class="t">${esc(i.text)}</span><span class="v" style="color:var(--good-ink)">100%</span></div>`).join('') : '<p class="empty">Появятся после первых визитов.</p>'}
        </section>
      </div>
    </div>
    <h2 class="sec-h">Список вопросов и спецзадание <span>% ответов «Да» · нажмите на этап</span></h2>
    ${stageCards(a.perItem, {
      stageRight: (its) => { const p = stagePct(its); return `<b class="qp ${barCls(p)}">${pctTxt(p)}</b>`; },
      right: (i) => `<b class="qp sm ${barCls(i.pct)}">${pctTxt(i.pct)}</b>`,
      body: (i) => `<div class="bar"><i class="${barCls(i.pct)}" style="width:${i.pct ?? 0}%"></i></div>
        <div class="chips"><span class="qw">вес ${i.weight}</span><span class="chip yes">Да ${i.yes}</span><span class="chip no">Нет ${i.no}</span>${i.alt_label ? `<span class="chip na">${esc(i.alt_label)} ${i.na}</span>` : ''}</div>
        ${i.comments.slice(0, 3).map((c) => `<p class="qc">«${esc(c)}»</p>`).join('')}`,
    })}`;
  root.innerHTML = frame('', body);
  document.getElementById('f-loc').addEventListener('change', (e) => { filters.location = e.target.value; renderOverview(); });
  document.getElementById('f-per').addEventListener('change', (e) => { filters.period = e.target.value; renderOverview(); });
  bindGo();
}

function bindGo() {
  root.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => { location.hash = el.dataset.go; }));
}

// ---------- Визиты ----------
function renderVisits(openForm) {
  const body = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div><h1>Визиты</h1><p class="p-sub">Создайте визит и отправьте гостю ссылку.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <a class="pbtn" href="#demo" target="_blank" rel="noopener" title="Демо-анкета: ничего не сохраняется">👁 Анкета глазами гостя</a>
        <button class="pbtn main" id="v-new">+ Новый визит</button>
      </div>
    </div>
    <section class="box" id="v-form-box" style="${openForm ? '' : 'display:none'}">${visitForm()}</section>
    <section class="box" id="v-share" style="display:none"></section>
    <section class="box">
      ${db.visits.length ? `<table><tr><th>Создан</th><th>Точка</th><th>Гость</th><th>Статус</th><th>Оценка</th></tr>
      ${db.visits.map((v) => `<tr class="link" data-go="#panel/visit/${v.id}"><td>${fmtDate(v.created_at)}</td><td>${esc(loc(v.location_id)?.name)}</td><td>${esc(guestName(v) || '—')}</td><td>${statusPill(v.status)}</td><td>${pctTxt(v.score_pct)}</td></tr>`).join('')}</table>`
      : '<p class="empty">Пока нет визитов.</p>'}
    </section>`;
  root.innerHTML = frame('visits', body);
  bindGo();
  document.getElementById('v-new').addEventListener('click', () => { document.getElementById('v-form-box').style.display = ''; });
  bindVisitForm();
}

function visitForm() {
  if (!db.locations.length) return '<p class="notice">Сначала добавьте хотя бы одну точку во вкладке «Точки».</p>';
  // Период только датами (без часов), в часовом поясе устройства.
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `<h3>Новый визит</h3>
  <form class="form" id="v-form">
    <label>Точка<select name="location_id" required>${db.locations.filter((l) => l.active).map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>
    <label>Период для визита: с<input type="date" name="date_from" value="${today}" required></label>
    <label>по<input type="date" name="date_to" value="${today}" required></label>
    <label>Чек до, ₽<input type="number" name="receipt_limit" min="0" value="2000"></label>
    <label>Вопрос 3: подать меню не позднее, мин<input type="number" name="threshold_03" min="1" value="3"></label>
    <label>Вопрос 13: подать заказ не позднее, мин<input type="number" name="threshold_13" min="1" value="15"></label>
    <label class="wide check"><input type="checkbox" name="has_special" id="v-special"><span>Спецзадание</span></label>
    <label class="wide" id="v-special-box" hidden>Что нужно сделать гостю<textarea name="special_task" rows="4" placeholder="Например: спросить о сезонном напитке"></textarea></label>
    <div class="actions wide"><button class="pbtn main" type="submit">Создать ссылку на визит</button></div>
  </form>`;
}

function bindVisitForm() {
  const form = document.getElementById('v-form');
  if (!form) return;
  // La tarea especial aparece al marcar la casilla; sin ella, el cliente no ve la pregunta 31.
  const special = document.getElementById('v-special'), specialBox = document.getElementById('v-special-box');
  special.addEventListener('change', () => { specialBox.hidden = !special.checked; if (special.checked) form.special_task.focus(); });
  form.addEventListener('reset', () => { specialBox.hidden = true; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const num = (k) => (f.get(k) === '' ? null : Number(f.get(k)));
    // «с» — с начала дня, «по» — до конца дня (время устройства).
    const day = (v, end) => { const [y, m, d] = String(v).split('-').map(Number); return new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0).toISOString(); };
    const row = {
      location_id: f.get('location_id'),
      window_start: day(f.get('date_from'), false), window_end: day(f.get('date_to'), true),
      receipt_limit: num('receipt_limit'),
      threshold_03: num('threshold_03') ?? 3, threshold_13: num('threshold_13') ?? 15,
      special_task: f.get('has_special') ? (f.get('special_task') || '').trim() || null : null,
    };
    if (Date.parse(row.window_end) < Date.parse(row.window_start)) return toast('Дата «по» не может быть раньше даты «с».');
    if (f.get('has_special') && !row.special_task) { form.special_task.focus(); return toast('Напишите спецзадание или снимите галочку.'); }
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    const r = await sb.from('tg_visits').insert(row).select().single();
    btn.disabled = false;
    if (r.error) return toast('Не удалось создать визит.');
    db.visits.unshift(r.data);
    form.reset();
    document.getElementById('v-form-box').style.display = 'none';
    showShare(document.getElementById('v-share'), r.data);
  });
}

async function showShare(box, visit) {
  const url = guestLink(visit.token);
  const text = `Здравствуйте! Ваше задание тайного гостя в Кофе Репаблик: ${url}`;
  box.style.display = '';
  box.innerHTML = `<h3>Ссылка для гостя — ${esc(loc(visit.location_id)?.name)}</h3>
    <div class="share">
      <div style="flex:1;min-width:240px"><code>${esc(url)}</code>
        <div class="actions">
          <button class="pbtn main" id="v-copy">Скопировать</button>
          <a class="pbtn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">WhatsApp</a>
          <a class="pbtn" target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent('Ваше задание тайного гостя в Кофе Репаблик')}">Telegram</a>
        </div>
        <p class="c" style="margin-top:8px;font-size:12.5px;color:var(--ink-soft)">Ссылка личная: не пересылайте её сотрудникам точки.</p>
      </div></div>`;
  document.getElementById('v-copy').addEventListener('click', async () => { await navigator.clipboard.writeText(url).catch(() => {}); toast('Ссылка скопирована'); });
  // Sin QR por decisión del usuario (18-12-2026). Si se agrega, la librería debe guardarse en el propio sitio,
  // nunca cargarse de un CDN: esta página tiene la sesión de la Dirección (CSP script-src 'self').
}

// ---------- Revisión de una visita ----------
async function renderReview(id) {
  const v = db.visits.find((x) => x.id === id);
  if (!v) { location.hash = '#panel/visits'; return; }
  root.innerHTML = frame('visits', '<p class="empty">Загрузка визита…</p>');
  const [ans, ph] = await Promise.all([
    sb.from('tg_answers').select('*').eq('visit_id', id),
    sb.from('tg_photos').select('*').eq('visit_id', id).eq('confirmed', true).order('created_at'),
  ]);
  const answers = ans.data || [];
  const photos = ph.data || [];
  const hashes = photos.map((p) => p.sha256).filter(Boolean);
  let others = new Set();
  if (hashes.length) {
    const r = await sb.from('tg_photos').select('sha256').in('sha256', hashes).neq('visit_id', id);
    others = new Set((r.data || []).map((x) => x.sha256));
  }
  const urls = new Map();
  if (photos.length) {
    // Se bajan con la sesión (no con enlaces firmados): así también se ven por el camino de Google.
    photoUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    await Promise.all(photos.map(async (p) => {
      const f = await sb.storage.from(PHOTO_BUCKET).download(p.path);
      if (f.error) return console.error(f.error);
      const u = URL.createObjectURL(f.data);
      photoUrls.push(u);
      urls.set(p.id, u);
    }));
  }
  const l = loc(v.location_id);
  const flags = computeFlags(v, photos, others);
  const ansBy = new Map(answers.map((a) => [a.item_no, a]));
  const phBy = (n) => photos.filter((p) => p.item_no === n);
  const queueNext = db.visits.find((x) => x.status === 'review' && x.id !== id);
  const body = `
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
      <div><h1>${esc(l?.name)} · ${statusPill(v.status)}</h1>
      <p class="p-sub">Гость: ${esc(guestName(v) || '—')} · ${periodText(v.window_start, v.window_end)}</p></div>
      <div class="stat hero" style="min-width:180px"><small>Оценка</small><b>${scoreBig(v.score_pct)}</b><em>по весу вопросов</em></div>
    </div>
    <section class="box"><h3>На что обратить внимание</h3>
      ${flags.length ? flags.map((f) => `<span class="flag ${f.severity === 'info' ? 'info' : ''}">⚑ ${esc(f.text_ru)}</span>`).join('') : '<p class="empty">Замечаний нет: даты фото, время визита и сумма чека в порядке.</p>'}
      <div class="row"><span class="t">Чек</span><span>${fmtMoney(v.receipt_amount)}${v.receipt_limit != null ? ` (лимит ${fmtMoney(v.receipt_limit)})` : ''}</span></div>
      ${phBy(null).length ? `<div class="thumbs">${phBy(null).map((p) => `<a href="${urls.get(p.id)}" target="_blank" rel="noopener"><img src="${urls.get(p.id)}" alt="Чек"></a>`).join('')}</div>` : ''}
    </section>
    ${v.status === 'review' ? `<section class="box no-print"><h3>Решение</h3>
      <textarea id="r-comment" class="field" rows="2" placeholder="Комментарий для гостя (обязателен, если возвращаете на доработку)" style="display:block;width:100%;background:#fff;color:var(--ink);border:1px solid var(--paper-line);border-radius:10px;padding:10px;font-size:14px"></textarea>
      <div class="actions"><button class="pbtn main" data-dec="accept">Принять</button><button class="pbtn" data-dec="return">Вернуть на доработку</button><button class="pbtn danger" data-dec="reject">Отклонить</button></div></section>` : ''}
    <section class="box no-print"><h3>Ответы тайного гостя</h3>
      <div class="actions"><a class="pbtn" href="#panel/visit/${id}/report">Отчёт (PDF)</a>${queueNext ? `<a class="pbtn" href="#panel/visit/${queueNext.id}">Следующая анкета →</a>` : ''}</div></section>
    <h2 class="sec-h"><span>нажмите на этап</span></h2>
    ${stageCards(itemsOf(v, ansBy), {
      note: (i) => { const n = phBy(i.item_no).length; return n ? `<span class="has-ph">${line('photo')}${n === 1 ? 'Есть фото' : `Фото: ${n}`}</span>` : ''; },
      stageRight: (its) => yesOf(its, ansBy),
      right: (i) => { const a = ansBy.get(i.item_no); return `<b class="qa ${a?.value || ''}">${ansLabel(i, a)}</b>`; },
      body: (i) => {
        const a = ansBy.get(i.item_no);
        return `<div class="chips"><span class="qw">вес ${i.weight}</span></div>${a?.minutes != null ? `<p class="qm">${a.minutes} мин</p>` : ''}${a?.comment ? `<p class="qc">«${esc(a.comment)}»</p>` : ''}
          ${phBy(i.item_no).length ? `<div class="thumbs">${phBy(i.item_no).map((p) => `<a href="${urls.get(p.id)}" target="_blank" rel="noopener"><img src="${urls.get(p.id)}" alt=""></a>`).join('')}</div>` : ''}`;
      },
    })}
    <section class="box no-print del-box"><h3>Удалить визит</h3>
      <p class="p-sub">Удаляются ответы, комментарии, фото и чек. Восстановить их нельзя.</p>
      <div class="actions"><button class="pbtn danger" id="r-delete">Удалить визит</button></div></section>`;
  root.innerHTML = frame('visits', body);
  document.getElementById('r-delete').addEventListener('click', (e) => deleteVisit(v, e.currentTarget));
  root.querySelectorAll('[data-dec]').forEach((b) => b.addEventListener('click', async () => {
    const comment = document.getElementById('r-comment').value;
    if (b.dataset.dec === 'return' && !comment.trim()) return toast('Напишите комментарий для гостя.');
    if (b.dataset.dec === 'reject' && !confirm('Отклонить анкету? Она не попадёт в рейтинг.')) return;
    const r = await sb.rpc('tg_admin_review', { p_visit_id: id, p_decision: b.dataset.dec, p_comment: comment || null });
    if (r.error) return toast('Не удалось сохранить решение.');
    await loadAll();
    toast('Сохранено');
    renderReview(id);
  }));
}

// Borra una visita para siempre: primero sus archivos de foto y después la visita
// (respuestas y registros de fotos se van en cascada). Si algo falla, avisa y no sigue.
async function deleteVisit(v, btn) {
  const who = [loc(v.location_id)?.name, guestName(v), fmtDate(v.submitted_at || v.created_at)].filter(Boolean).join(' · ');
  if (!confirm(`Удалить визит навсегда?\n\n${who}\n\nОтветы, фото и чек восстановить нельзя.${v.status === 'accepted' ? ' Визит исчезнет из рейтинга.' : ''}`)) return;
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Удаляем…';
  btn.closest('.box').querySelector('.form-err')?.remove();
  try {
    const ph = await sb.from('tg_photos').select('path').eq('visit_id', v.id);
    if (ph.error) throw ph.error;
    if (ph.data.length) {
      const rm = await sb.storage.from(PHOTO_BUCKET).remove(ph.data.map((p) => p.path));
      if (rm.error) throw rm.error;
    }
    const r = await sb.from('tg_visits').delete().eq('id', v.id).select('id');
    if (r.error) throw r.error;
    if (!r.data?.length) throw new Error('no_rows');
    db.visits = db.visits.filter((x) => x.id !== v.id);
    db.answers = db.answers.filter((x) => x.visit_id !== v.id);
    location.hash = '#panel/visits';
    toast('Визит удалён');
  } catch (err) {
    console.error(err);
    btn.disabled = false; btn.textContent = label;
    const p = document.createElement('p');
    p.className = 'notice form-err'; p.setAttribute('role', 'alert');
    p.textContent = 'Не удалось удалить визит. Проверьте интернет и попробуйте ещё раз.';
    btn.closest('.box').append(p);
  }
}

// ---------- Отчёт ----------
async function renderReport(id) {
  const v = db.visits.find((x) => x.id === id);
  if (!v) { location.hash = '#panel/visits'; return; }
  const { data: answers } = await sb.from('tg_answers').select('*').eq('visit_id', id);
  const by = new Map((answers || []).map((a) => [a.item_no, a]));
  root.innerHTML = frame('visits', `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><img src="shared/logo-turquesa.svg" alt="" style="height:36px"><h1 style="margin-top:8px">Отчёт тайного гостя</h1>
      <p class="p-sub">${esc(loc(v.location_id)?.name)} · ${fmtTime(v.submitted_at)} · гость: ${esc(guestName(v) || '—')}</p></div>
      <div class="stat hero"><small>Оценка</small><b>${scoreBig(v.score_pct)}</b><em>по весу вопросов</em></div>
    </div>
    <div class="actions no-print"><button class="pbtn main" id="rep-print">Печать / PDF</button><a class="pbtn" href="#panel/visit/${id}">← Назад</a></div>
    ${stageCards(itemsOf(v, by), {
      open: true,
      stageRight: (its) => yesOf(its, by),
      right: (i) => { const a = by.get(i.item_no); return `<b class="qa ${a?.value || ''}">${ansLabel(i, a)}</b>`; },
      body: (i) => { const a = by.get(i.item_no); return `${a?.minutes != null ? `<p class="qm">${a.minutes} мин</p>` : ''}${a?.comment ? `<p class="qc">«${esc(a.comment)}»</p>` : ''}`; },
    })}`);
  document.getElementById('rep-print').addEventListener('click', () => window.print());
}

// Guarda un registro de «Точки» o «Гости». Pensado para redes lentas del celular:
// avisa enseguida, no recarga todo el panel, y el id se crea aquí: reintentar no duplica el registro.
async function saveRow(form, table, key, id, row) {
  const btn = form.querySelector('button[type=submit]');
  if (btn.disabled) return false;
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Сохраняем…';
  form.querySelector('.form-err')?.remove();
  try {
    const rowId = id || (form.dataset.newId ||= crypto.randomUUID());
    const q = id ? sb.from(table).update(row).eq('id', id) : sb.from(table).upsert({ id: rowId, ...row });
    const r = await q.select().abortSignal(AbortSignal.timeout(25000));
    if (r.error) throw r.error;
    if (!r.data?.length) throw new Error('no_rows');
    const by = key === 'guests' ? 'alias' : 'name';
    db[key] = [...db[key].filter((x) => x.id !== rowId), r.data[0]].sort((a, b) => a[by].localeCompare(b[by], 'ru'));
    return true;
  } catch (err) {
    console.error(err);
    btn.disabled = false; btn.textContent = label;
    const p = document.createElement('p');
    p.className = 'notice wide form-err'; p.setAttribute('role', 'alert');
    p.textContent = 'Не удалось сохранить. Проверьте интернет; если не поможет, войдите в приложение команды заново.';
    form.append(p);
    return false;
  }
}

// ---------- Точки ----------
function renderLocations() {
  const body = `<h1>Точки</h1><p class="p-sub">Заведения, которые проверяют тайные гости.</p>
    <section class="box"><h3 id="l-title">Новая точка</h3>
      <form class="form" id="l-form"><input type="hidden" name="id">
        <label>Название<input name="name" required placeholder="Кофе Репаблик · Муравьёва-Амурского 9"></label>
        <label>Адрес<input name="address"></label>
        <label>Активна<select name="active"><option value="true">да</option><option value="false">нет</option></select></label>
        <div class="actions wide"><button class="pbtn main" type="submit">Сохранить</button><button class="pbtn" type="reset" id="l-cancel">Очистить</button></div>
      </form></section>
    <section class="box">${db.locations.length ? `<table><tr><th>Точка</th><th>Визиты</th><th></th></tr>${db.locations.map((l) => `<tr><td>${esc(l.name)}<div class="c">${esc(l.address || '')}${l.active ? '' : ' · не активна'}</div></td><td>${db.visits.filter((v) => v.location_id === l.id).length}</td><td><button class="pbtn" data-edit="${l.id}">Изменить</button></td></tr>`).join('')}</table>` : '<p class="empty">Пока нет точек.</p>'}</section>`;
  root.innerHTML = frame('locations', body);
  const form = document.getElementById('l-form');
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const l = loc(b.dataset.edit);
    for (const k of ['id', 'name', 'address']) form[k].value = l[k] ?? '';
    form.active.value = String(l.active);
    document.getElementById('l-title').textContent = 'Изменить точку';
    window.scrollTo(0, 0);
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const row = { name: f.get('name').trim(), address: f.get('address') || null, active: f.get('active') === 'true' };
    const id = f.get('id');
    if (await saveRow(form, 'tg_locations', 'locations', id, row)) { renderLocations(); toast('Сохранено'); }
  });
}

// ---------- Гости ----------
function renderGuests() {
  const body = `<h1>Гости</h1><p class="p-sub">Тайные гости: только имя или псевдоним и контакт. Сотрудники этот список не видят.</p>
    <section class="box"><h3 id="g-title">Новый гость</h3>
      <form class="form" id="g-form"><input type="hidden" name="id">
        <label>Имя или псевдоним<input name="alias" required></label>
        <label>Контакт (WhatsApp / Telegram)<input name="contact"></label>
        <div class="actions wide"><button class="pbtn main" type="submit">Сохранить</button><button class="pbtn" type="reset">Очистить</button></div>
      </form></section>
    <section class="box">${db.guests.length ? `<table><tr><th>Гость</th><th>Принято</th><th>На доработке</th><th>Последний визит</th><th></th></tr>${db.guests.map((g) => {
      const vs = db.visits.filter((v) => v.guest_id === g.id);
      const last = vs.filter((v) => v.submitted_at).sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at))[0];
      return `<tr><td>${esc(g.alias)}<div class="c">${esc(g.contact || '')}</div></td><td>${vs.filter((v) => v.status === 'accepted').length}</td><td>${vs.filter((v) => v.status === 'returned').length}</td><td>${last ? `${fmtDate(last.submitted_at)} · ${esc(loc(last.location_id)?.name)}` : '—'}</td><td><button class="pbtn" data-edit="${g.id}">Изменить</button></td></tr>`;
    }).join('')}</table>` : '<p class="empty">Пока нет гостей.</p>'}</section>`;
  root.innerHTML = frame('guests', body);
  const form = document.getElementById('g-form');
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const g = guest(b.dataset.edit);
    form.id.value = g.id; form.alias.value = g.alias; form.contact.value = g.contact || '';
    document.getElementById('g-title').textContent = 'Изменить гостя';
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const row = { alias: f.get('alias').trim(), contact: f.get('contact').trim() || null };
    const id = f.get('id');
    if (await saveRow(form, 'tg_guests', 'guests', id, row)) { renderGuests(); toast('Сохранено'); }
  });
}

// ---------- Чек-лист (solo lectura) + mantenimiento ----------
function renderChecklist() {
  const total = db.items.reduce((s, i) => s + (i.weight || 0), 0);
  root.innerHTML = frame('checklist', `<h1>Чек-лист</h1><p class="p-sub">31 вопрос — как в документе «Чек-лист тайного гостя». Оценка = сумма весов вопросов с ответом «Да» ÷ сумма всех весов (${total}). «Нет» и третий вариант ответа дают 0. Если третий вариант значит, что всё было хорошо, вопрос не входит в расчёт. Без спецзадания вопрос 31 не задаётся и не считается.</p>
    ${stageCards(db.items, {
      stageRight: (its) => `${its.length} вопр. · вес ${its.reduce((s, i) => s + i.weight, 0)}`,
      right: (i) => `<span class="qw">вес ${i.weight}</span>`,
      body: (i) => `<div class="chips"><span class="chip yes">Да</span><span class="chip no">Нет</span>${i.alt_label ? `<span class="chip na">${esc(i.alt_label)}${i.na_neutral ? ' · не считается' : ''}</span>` : ''}</div>
        <div class="chips"><span class="rule">💬 ${RULE.comment[i.comment_rule]}</span><span class="rule">📷 ${RULE.photo[i.photo_rule]}</span></div>`,
    })}
    <section class="box no-print"><h3>Хранилище фото</h3><p class="c" id="c-usage">Считаем…</p>
      <div class="actions"><button class="pbtn" id="c-clean">Очистить лишние фото (отклонённые визиты старше 90 дней и незавершённые загрузки)</button></div></section>`);
  sb.from('tg_photos').select('id', { count: 'exact', head: true }).then(({ count }) => {
    const el = document.getElementById('c-usage');
    if (el) el.textContent = `Фото: ${count ?? 0} · примерно ${Math.round(((count ?? 0) * 0.3) * 10) / 10} МБ из 1024 МБ бесплатного плана.`;
  });
  document.getElementById('c-clean').addEventListener('click', async () => {
    const { data, error } = await sb.rpc('tg_admin_cleanup_candidates');
    if (error) return toast('Ошибка');
    if (!data.length) return toast('Нечего очищать.');
    if (!confirm(`Удалить ${data.length} лишних фото? Это нельзя отменить.`)) return;
    const rm = await sb.storage.from(PHOTO_BUCKET).remove(data.map((p) => p.path));
    if (rm.error) return toast('Не удалось удалить файлы.');
    await sb.from('tg_photos').delete().in('id', data.map((p) => p.photo_id));
    toast(`Удалено фото: ${data.length}`);
    renderChecklist();
  });
}
