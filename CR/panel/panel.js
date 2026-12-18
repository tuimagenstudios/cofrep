// Panel «Мнение гостя» — solo Андрей, Мария y Tuimagen Studio (tg_can_view). Todo el texto visible en ruso.
import { sb, esc, fmtTime, fmtDate, fmtMoney } from '../shared/sb.js';
import { PHOTO_BUCKET } from '../shared/config.js';
import { analyze, toTen } from '../shared/analysis.js';
import { computeFlags } from '../shared/flags.js';
import { distanceMeters } from '../shared/geo.js';
import { showNotFound } from '../shared/notfound.js';

const STATUS = { created: 'создан', in_progress: 'в процессе', review: 'на проверке', returned: 'на доработке', accepted: 'принят', rejected: 'отклонён' };
const ANS = { yes: 'ДА', no: 'НЕТ', na: 'Не было' };
const NAV = [['', 'Мнение гостя'], ['visits', 'Визиты'], ['locations', 'Точки'], ['guests', 'Гости'], ['checklist', 'Чек-лист']];
const TEAM_APP = '/Coffeerepublic/';
const REPEAT_DAYS = 60;

let root;
let db = { items: [], locations: [], guests: [], visits: [], answers: [] };
let filters = { location: 'all', period: '90' };

export async function startPanel(el) {
  root = el;
  // Sin sesión o fuera de la lista (Андрей, Мария, Tuimagen Studio): 404 genérico, la página «no existe».
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showNotFound(root);
  const { data: ok, error } = await sb.rpc('tg_can_view');
  if (error || ok !== true) return showNotFound(root);
  document.body.classList.add('panel-body');
  await loadAll();
  window.addEventListener('hashchange', route);
  route();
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
  for (let i = 0; i < ids.length; i += 100) {
    const r = await sb.from('tg_answers').select('visit_id,item_no,value,comment').in('visit_id', ids.slice(i, i + 100));
    if (r.error) throw r.error;
    db.answers.push(...r.data);
  }
}

// ---------- utilidades ----------
const loc = (id) => db.locations.find((l) => l.id === id);
const guest = (id) => db.guests.find((g) => g.id === id);
const ten = (pct) => (pct == null ? '—' : String(toTen(pct)).replace('.', ','));
const pctTxt = (p) => (p == null ? '—' : `${String(p).replace('.', ',')}%`);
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
      <img src="shared/logo-bronce.svg" alt="Кофе Репаблик">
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
  const delta = a.avgTen != null && prevA.avgTen != null ? Math.round((a.avgTen - prevA.avgTen) * 10) / 10 : null;
  const queue = db.visits.filter((v) => v.status === 'review');
  const noVisits = db.locations.filter((l) => l.active && !db.visits.some((v) => v.location_id === l.id && v.status === 'accepted'));

  const ranking = db.locations.filter((l) => l.active).map((l) => {
    const vs = db.visits.filter((v) => v.location_id === l.id && v.status === 'accepted')
      .sort((x, y) => Date.parse(y.submitted_at) - Date.parse(x.submitted_at));
    const avg = vs.length ? vs.reduce((s, v) => s + Number(v.score_pct || 0), 0) / vs.length : null;
    return { l, avg, last: vs[0], prev: vs[1], n: vs.length };
  }).sort((x, y) => (y.avg ?? -1) - (x.avg ?? -1));

  const body = `
    <h1>Мнение гостя</h1>
    <p class="p-sub">Что сказали тайные гости: оценка из 10, процент по каждому из 25 вопросов и что улучшить.</p>
    <div class="p-filters">
      <select id="f-loc"><option value="all">Все точки</option>${db.locations.map((l) => `<option value="${l.id}" ${filters.location === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
      <select id="f-per">${[['30', '30 дней'], ['90', '90 дней'], ['365', 'Год'], ['all', 'Всё время']].map(([v, t]) => `<option value="${v}" ${filters.period === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
    </div>
    <div class="p-grid">
      <div class="stat hero"><small>Оценка гостей</small><b>${ten(a.avgPct)}<span style="font-size:20px;opacity:.7"> / 10</span></b><em>${pctTxt(a.avgPct)} ответов «ДА»${delta != null ? ` · ${delta >= 0 ? '+' : ''}${String(delta).replace('.', ',')} к прошлому периоду` : ''}</em></div>
      <div class="stat"><small>Принятых визитов</small><b>${a.visits}</b><em>за выбранный период</em></div>
      <div class="stat"><small>Ждут проверки</small><b>${queue.length}</b><em style="color:#7a4b12">${queue.length ? 'анкеты в очереди' : 'очередь пуста'}</em></div>
      <div class="stat"><small>Точки без визитов</small><b>${noVisits.length}</b><em style="color:${noVisits.length ? '#a3452b' : ''}">${noVisits.map((l) => esc(l.name)).join(', ') || 'все проверены'}</em></div>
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
        <section class="box">
          <h3>По блокам</h3>
          ${a.perBlock.map((b) => `<div class="row"><span class="t">${String(b.block_no).padStart(2, '0')} ${esc(b.title)}</span><span class="bar"><i class="${barCls(b.pct)}" style="width:${b.pct ?? 0}%"></i></span><span class="v">${pctTxt(b.pct)}</span></div>`).join('')}
        </section>
      </div>
      <div>
        <section class="box">
          <h3>Рейтинг точек</h3>
          ${ranking.length ? `<table><tr><th>Точка</th><th>Оценка</th><th>Последний</th></tr>${ranking.map((r) => `
            <tr><td>${esc(r.l.name)}<div class="c">${r.n} виз.</div></td>
            <td>${r.avg == null ? '<span style="color:#a3452b">нет визитов</span>' : `<b>${ten(r.avg)}</b>/10`}</td>
            <td>${r.last ? `${fmtDate(r.last.submitted_at)}${r.prev ? ` <span class="c">${Number(r.last.score_pct) >= Number(r.prev.score_pct) ? '▲' : '▼'}</span>` : ''}` : '—'}</td></tr>`).join('')}</table>`
            : `<p class="empty">Добавьте точки во вкладке «Точки».</p>`}
        </section>
        <section class="box">
          <h3>Очередь проверки</h3>
          ${queue.length ? `<table>${queue.map((v) => `<tr class="link" data-go="#panel/visit/${v.id}"><td>${esc(loc(v.location_id)?.name)}<div class="c">${esc(guest(v.guest_id)?.alias || 'без гостя')} · ${fmtTime(v.submitted_at)}</div></td><td>${ten(v.score_pct)}/10</td></tr>`).join('')}</table>` : '<p class="empty">Новых анкет нет.</p>'}
        </section>
        <section class="box">
          <h3>Сильные стороны</h3>
          ${a.strengths.length ? a.strengths.slice(0, 6).map((i) => `<div class="row"><span class="n">${i.item_no}</span><span class="t">${esc(i.text)}</span><span class="v" style="color:#496439">100%</span></div>`).join('') : '<p class="empty">Появятся после первых визитов.</p>'}
        </section>
      </div>
    </div>
    <section class="box" style="margin-top:16px">
      <h3>Все 25 вопросов</h3>
      ${a.perItem.map((i) => `<div class="row"><span class="n">${i.item_no}</span><span class="t">${esc(i.text)}<div class="c">ДА ${i.yes} · НЕТ ${i.no} · не было ${i.na}</div></span><span class="bar"><i class="${barCls(i.pct)}" style="width:${i.pct ?? 0}%"></i></span><span class="v">${pctTxt(i.pct)}</span></div>`).join('')}
    </section>`;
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
      <div><h1>Визиты</h1><p class="p-sub">Создайте визит и отправьте гостю ссылку или QR-код.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <a class="pbtn" href="#demo" target="_blank" rel="noopener" title="Демо-анкета: ничего не сохраняется">👁 Анкета глазами гостя</a>
        <button class="pbtn main" id="v-new">+ Новый визит</button>
      </div>
    </div>
    <section class="box" id="v-form-box" style="${openForm ? '' : 'display:none'}">${visitForm()}</section>
    <section class="box" id="v-share" style="display:none"></section>
    <section class="box">
      ${db.visits.length ? `<table><tr><th>Создан</th><th>Точка</th><th>Гость</th><th>Статус</th><th>Оценка</th></tr>
      ${db.visits.map((v) => `<tr class="link" data-go="#panel/visit/${v.id}"><td>${fmtDate(v.created_at)}</td><td>${esc(loc(v.location_id)?.name)}</td><td>${esc(guest(v.guest_id)?.alias || '—')}</td><td>${statusPill(v.status)}</td><td>${v.score_pct == null ? '—' : `${ten(v.score_pct)}/10`}</td></tr>`).join('')}</table>`
      : '<p class="empty">Пока нет визитов.</p>'}
    </section>`;
  root.innerHTML = frame('visits', body);
  bindGo();
  document.getElementById('v-new').addEventListener('click', () => { document.getElementById('v-form-box').style.display = ''; });
  bindVisitForm();
}

function visitForm() {
  if (!db.locations.length) return '<p class="notice">Сначала добавьте хотя бы одну точку во вкладке «Точки».</p>';
  const now = new Date();
  const d = (h) => { const x = new Date(now); x.setHours(h, 0, 0, 0); return x.toISOString().slice(0, 16); };
  return `<h3>Новый визит</h3>
  <form class="form" id="v-form">
    <label>Точка<select name="location_id" required>${db.locations.filter((l) => l.active).map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>
    <label>Гость<select name="guest_id"><option value="">— без гостя —</option>${db.guests.map((g) => `<option value="${g.id}">${esc(g.alias)}</option>`).join('')}</select></label>
    <label>Начало окна<input type="datetime-local" name="window_start" value="${d(12)}" required></label>
    <label>Конец окна<input type="datetime-local" name="window_end" value="${d(15)}" required></label>
    <label>Что заказать<input name="order_text" placeholder="капучино + десерт"></label>
    <label>Чек до, ₸<input type="number" name="receipt_limit" min="0" placeholder="4500"></label>
    <label>Вопрос 03: подойти с меню за, мин<input type="number" name="threshold_03" min="1" value="5"></label>
    <label>Вопрос 09: подать за, мин<input type="number" name="threshold_09" min="1" value="15"></label>
    <label class="wide">Спецзадание (вопрос 25)<input name="special_task" placeholder="Например: спросить о сезонном напитке"></label>
    <label class="wide">Легенда для гостя<textarea name="legend" rows="2" placeholder="Например: вы пришли с подругой и выбираете десерт"></textarea></label>
    <p class="notice wide" id="v-repeat" style="display:none"></p>
    <div class="actions wide"><button class="pbtn main" type="submit">Создать и получить ссылку</button></div>
  </form>`;
}

function bindVisitForm() {
  const form = document.getElementById('v-form');
  if (!form) return;
  const checkRepeat = () => {
    const g = form.guest_id.value, l = form.location_id.value;
    const since = Date.now() - REPEAT_DAYS * 86400000;
    const hit = db.visits.find((v) => v.guest_id === g && v.location_id === l && g && Date.parse(v.created_at) >= since);
    const el = document.getElementById('v-repeat');
    el.style.display = hit ? '' : 'none';
    if (hit) el.textContent = `Этот гость был на точке ${fmtDate(hit.submitted_at || hit.created_at)} — сотрудники могут его узнать.`;
  };
  form.guest_id.addEventListener('change', checkRepeat);
  form.location_id.addEventListener('change', checkRepeat);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const num = (k) => (f.get(k) === '' ? null : Number(f.get(k)));
    const row = {
      location_id: f.get('location_id'), guest_id: f.get('guest_id') || null,
      window_start: new Date(f.get('window_start')).toISOString(), window_end: new Date(f.get('window_end')).toISOString(),
      order_text: f.get('order_text') || null, receipt_limit: num('receipt_limit'),
      threshold_03: num('threshold_03') ?? 5, threshold_09: num('threshold_09') ?? 15,
      special_task: f.get('special_task') || null, legend: f.get('legend') || null,
    };
    if (Date.parse(row.window_end) <= Date.parse(row.window_start)) return toast('Конец окна должен быть позже начала.');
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
        <p class="c" style="margin-top:8px;font-size:12.5px;color:#715a45">Ссылка личная: не пересылайте её сотрудникам точки.</p>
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
    const s = await sb.storage.from(PHOTO_BUCKET).createSignedUrls(photos.map((p) => p.path), 600);
    (s.data || []).forEach((x, i) => urls.set(photos[i].id, x.signedUrl));
  }
  const l = loc(v.location_id);
  const flags = computeFlags(v, l, photos, others);
  const dist = v.checkin_lat != null && l?.lat != null ? Math.round(distanceMeters(v.checkin_lat, v.checkin_lng, l.lat, l.lng)) : null;
  const ansBy = new Map(answers.map((a) => [a.item_no, a]));
  const phBy = (n) => photos.filter((p) => p.item_no === n);
  const queueNext = db.visits.find((x) => x.status === 'review' && x.id !== id);
  const blocks = [...new Set(db.items.map((i) => i.block_no))];

  const body = `
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
      <div><h1>${esc(l?.name)} · ${statusPill(v.status)}</h1>
      <p class="p-sub">Гость: ${esc(guest(v.guest_id)?.alias || '—')} · окно ${fmtTime(v.window_start)}–${new Date(v.window_start).toDateString() === new Date(v.window_end).toDateString() ? fmtTime(v.window_end).slice(-5) : fmtTime(v.window_end)} · отправлено ${fmtTime(v.submitted_at)}</p></div>
      <div class="stat hero" style="min-width:180px"><small>Оценка</small><b>${ten(v.score_pct)}<span style="font-size:18px;opacity:.7"> / 10</span></b><em>${pctTxt(v.score_pct)}</em></div>
    </div>
    <section class="box"><h3>На что обратить внимание</h3>
      ${flags.length ? flags.map((f) => `<span class="flag ${f.severity === 'info' ? 'info' : ''}">⚑ ${esc(f.text_ru)}</span>`).join('') : '<p class="empty">Подозрительного не найдено.</p>'}
      <div class="row"><span class="t">«Я на месте»</span><span>${fmtTime(v.checkin_at)}${dist != null ? ` · ${dist} м от точки` : ''}</span></div>
      <div class="row"><span class="t">Заказал / получил / оплатил / ушёл</span><span>${[v.ordered_at, v.received_at, v.paid_at, v.left_at].map((t) => (t ? fmtTime(t).slice(-5) : '—')).join(' · ')}</span></div>
      <div class="row"><span class="t">Чек</span><span>${fmtMoney(v.receipt_amount)}${v.receipt_limit != null ? ` (лимит ${fmtMoney(v.receipt_limit)})` : ''}</span></div>
      ${phBy(null).length ? `<div class="thumbs">${phBy(null).map((p) => `<a href="${urls.get(p.id)}" target="_blank" rel="noopener"><img src="${urls.get(p.id)}" alt="Чек"></a>`).join('')}</div>` : ''}
    </section>
    ${v.status === 'review' ? `<section class="box no-print"><h3>Решение</h3>
      <textarea id="r-comment" class="field" rows="2" placeholder="Комментарий для гостя (обязателен, если возвращаете на доработку)" style="background:#fff;color:#38281e;border-color:#ddcdb7"></textarea>
      <div class="actions"><button class="pbtn main" data-dec="accept">Принять</button><button class="pbtn" data-dec="return">Вернуть на доработку</button><button class="pbtn danger" data-dec="reject">Отклонить</button></div></section>` : ''}
    <section class="box no-print"><h3>Возмещение чека</h3>
      <select id="r-reimb">${[['none', 'не нужно'], ['to_pay', 'к оплате'], ['paid', 'оплачено']].map(([k, t]) => `<option value="${k}" ${v.reimbursement === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="actions"><a class="pbtn" href="#panel/visit/${id}/report">Отчёт (PDF)</a>${['created', 'in_progress', 'returned'].includes(v.status) ? '<button class="pbtn" id="r-share">Ссылка для гостя</button>' : ''}${queueNext ? `<a class="pbtn" href="#panel/visit/${queueNext.id}">Следующая анкета →</a>` : ''}</div>
      <div id="r-share-box"></div></section>
    <section class="box answers"><h3>Ответы</h3>
      ${blocks.map((b) => {
        const its = db.items.filter((i) => i.block_no === b);
        return `<p class="eyebrow" style="color:#865417;margin-top:12px">${String(b).padStart(2, '0')} ${esc(its[0].block_title)}</p>${its.map((i) => {
          const a = ansBy.get(i.item_no);
          return `<div class="ans-row"><span class="n">${i.item_no}</span><div>${esc(i.text)}${a?.minutes != null ? `<div class="c">${a.minutes} мин</div>` : ''}${a?.comment ? `<div class="c">«${esc(a.comment)}»</div>` : ''}${phBy(i.item_no).length ? `<div class="thumbs">${phBy(i.item_no).map((p) => `<a href="${urls.get(p.id)}" target="_blank" rel="noopener"><img src="${urls.get(p.id)}" alt=""></a>`).join('')}</div>` : ''}</div><span class="ans-v ${a?.value || ''}">${a ? ANS[a.value] : '—'}</span></div>`;
        }).join('')}`;
      }).join('')}
    </section>`;
  root.innerHTML = frame('visits', body);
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
  document.getElementById('r-reimb').addEventListener('change', async (e) => {
    const r = await sb.rpc('tg_admin_set_reimbursement', { p_visit_id: id, p_value: e.target.value });
    if (r.error) return toast('Ошибка');
    v.reimbursement = e.target.value; toast('Сохранено');
  });
  document.getElementById('r-share')?.addEventListener('click', () => showShare(document.getElementById('r-share-box'), v));
}

// ---------- Отчёт ----------
async function renderReport(id) {
  const v = db.visits.find((x) => x.id === id);
  if (!v) { location.hash = '#panel/visits'; return; }
  const { data: answers } = await sb.from('tg_answers').select('*').eq('visit_id', id);
  const by = new Map((answers || []).map((a) => [a.item_no, a]));
  const blocks = [...new Set(db.items.map((i) => i.block_no))];
  root.innerHTML = frame('visits', `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><img src="shared/logo-bronce.svg" alt="" style="height:36px"><h1 style="margin-top:8px">Отчёт тайного гостя</h1>
      <p class="p-sub">${esc(loc(v.location_id)?.name)} · ${fmtTime(v.checkin_at || v.submitted_at)} · гость: ${esc(guest(v.guest_id)?.alias || '—')}</p></div>
      <div class="stat hero"><small>Оценка</small><b>${ten(v.score_pct)}<span style="font-size:18px;opacity:.7"> / 10</span></b><em>${pctTxt(v.score_pct)}</em></div>
    </div>
    <div class="actions no-print"><button class="pbtn main" id="rep-print">Печать / PDF</button><a class="pbtn" href="#panel/visit/${id}">← Назад</a></div>
    ${blocks.map((b) => {
      const its = db.items.filter((i) => i.block_no === b);
      return `<section class="box answers"><h3>${String(b).padStart(2, '0')} ${esc(its[0].block_title)}</h3>${its.map((i) => {
        const a = by.get(i.item_no);
        return `<div class="ans-row"><span class="n">${i.item_no}</span><div>${esc(i.text)}${a?.comment ? `<div class="c">«${esc(a.comment)}»</div>` : ''}</div><span class="ans-v ${a?.value || ''}">${a ? ANS[a.value] : '—'}</span></div>`;
      }).join('')}</section>`;
    }).join('')}`);
  document.getElementById('rep-print').addEventListener('click', () => window.print());
}

// ---------- Точки ----------
function renderLocations() {
  const body = `<h1>Точки</h1><p class="p-sub">Координаты нужны, чтобы проверять, был ли гость на месте. Их можно скопировать из Google Maps (правый клик по точке).</p>
    <section class="box"><h3 id="l-title">Новая точка</h3>
      <form class="form" id="l-form"><input type="hidden" name="id">
        <label>Название<input name="name" required placeholder="Кофе Репаблик · Абая 52"></label>
        <label>Адрес<input name="address"></label>
        <label>Широта<input name="lat" type="number" step="any" placeholder="43.2380"></label>
        <label>Долгота<input name="lng" type="number" step="any" placeholder="76.9450"></label>
        <label>Радиус, м<input name="radius_m" type="number" min="50" value="300"></label>
        <label>Активна<select name="active"><option value="true">да</option><option value="false">нет</option></select></label>
        <div class="actions wide"><button class="pbtn main" type="submit">Сохранить</button><button class="pbtn" type="reset" id="l-cancel">Очистить</button></div>
      </form></section>
    <section class="box">${db.locations.length ? `<table><tr><th>Точка</th><th>Координаты</th><th>Визиты</th><th></th></tr>${db.locations.map((l) => `<tr><td>${esc(l.name)}<div class="c">${esc(l.address || '')}${l.active ? '' : ' · не активна'}</div></td><td class="c">${l.lat != null ? `${l.lat}, ${l.lng} · ${l.radius_m} м` : '<span style="color:#a3452b">нет</span>'}</td><td>${db.visits.filter((v) => v.location_id === l.id).length}</td><td><button class="pbtn" data-edit="${l.id}">Изменить</button></td></tr>`).join('')}</table>` : '<p class="empty">Пока нет точек.</p>'}</section>`;
  root.innerHTML = frame('locations', body);
  const form = document.getElementById('l-form');
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const l = loc(b.dataset.edit);
    for (const k of ['id', 'name', 'address', 'lat', 'lng', 'radius_m']) form[k].value = l[k] ?? '';
    form.active.value = String(l.active);
    document.getElementById('l-title').textContent = 'Изменить точку';
    window.scrollTo(0, 0);
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const n = (k) => (f.get(k) === '' ? null : Number(f.get(k)));
    const row = { name: f.get('name'), address: f.get('address') || null, lat: n('lat'), lng: n('lng'), radius_m: n('radius_m') ?? 300, active: f.get('active') === 'true' };
    const id = f.get('id');
    const r = id ? await sb.from('tg_locations').update(row).eq('id', id) : await sb.from('tg_locations').insert(row);
    if (r.error) return toast('Не удалось сохранить точку.');
    await loadAll(); toast('Сохранено'); renderLocations();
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
    const row = { alias: f.get('alias'), contact: f.get('contact') || null };
    const id = f.get('id');
    const r = id ? await sb.from('tg_guests').update(row).eq('id', id) : await sb.from('tg_guests').insert(row);
    if (r.error) return toast('Не удалось сохранить.');
    await loadAll(); toast('Сохранено'); renderGuests();
  });
}

// ---------- Чек-лист (solo lectura) + mantenimiento ----------
function renderChecklist() {
  const blocks = [...new Set(db.items.map((i) => i.block_no))];
  root.innerHTML = frame('checklist', `<h1>Чек-лист</h1><p class="p-sub">25 критериев — как в документе «Чек-лист тайного гостя». Ответы: ДА / НЕТ / Не было (не влияет на оценку).</p>
    ${blocks.map((b) => {
      const its = db.items.filter((i) => i.block_no === b);
      return `<section class="box"><h3>${String(b).padStart(2, '0')} ${esc(its[0].block_title)}</h3>${its.map((i) => `<div class="row"><span class="n">${i.item_no}</span><span class="t">${esc(i.text)}</span></div>`).join('')}</section>`;
    }).join('')}
    <section class="box no-print"><h3>Хранилище фото</h3><p class="c" id="c-usage">Считаем…</p>
      <div class="actions"><button class="pbtn" id="c-clean">Очистить фото отклонённых визитов (старше 90 дней)</button></div></section>`);
  sb.from('tg_photos').select('id', { count: 'exact', head: true }).then(({ count }) => {
    const el = document.getElementById('c-usage');
    if (el) el.textContent = `Фото: ${count ?? 0} · примерно ${Math.round(((count ?? 0) * 0.3) * 10) / 10} МБ из 1024 МБ бесплатного плана.`;
  });
  document.getElementById('c-clean').addEventListener('click', async () => {
    const { data, error } = await sb.rpc('tg_admin_cleanup_candidates');
    if (error) return toast('Ошибка');
    if (!data.length) return toast('Нечего очищать.');
    if (!confirm(`Удалить ${data.length} фото отклонённых визитов? Это нельзя отменить.`)) return;
    const rm = await sb.storage.from(PHOTO_BUCKET).remove(data.map((p) => p.path));
    if (rm.error) return toast('Не удалось удалить файлы.');
    await sb.from('tg_photos').delete().in('id', data.map((p) => p.photo_id));
    toast(`Удалено фото: ${data.length}`);
    renderChecklist();
  });
}
