// Anketa del cliente misterioso (тайный гость). Todo el texto visible está en ruso.
import { sb, esc, isNetworkError, fmtTime, fmtMoney } from '../shared/sb.js';
import { PHOTO_BUCKET } from '../shared/config.js';
import { createQueue } from '../shared/offlineQueue.js';
import { computeScore, blockScores, suggestMinutesAnswer } from '../shared/score.js';
import { preparePhoto } from './photos.js';
import { putPending, listPending, removePending } from './idb.js';
import { showNotFound } from '../shared/notfound.js';
import { drain, classifyUploadError } from './sync.js';

const T = {
  badLink: 'Ссылка недействительна. Проверьте, что открыли её полностью, или попросите новую.',
  closed: 'Визит закрыт. Спасибо за помощь!',
  late: 'Время визита истекло. Если вы уже были на точке, свяжитесь с координатором.',
  loadErr: 'Не удалось загрузить анкету. Проверьте интернет и обновите страницу.',
  saved: 'Сохранено', waiting: 'Ждёт сети',
  start: 'Открыть анкету →', next: 'Далее', back: '←', toSummary: 'К итогу',
  yes: 'ДА', no: 'НЕТ', na: 'Не было',
  commentPh: 'Комментарий', commentReq: 'Напишите комментарий: при «НЕТ» и «Не было» он обязателен.',
  minutes: 'Сколько минут?', addPhoto: '+', photoLimit: 'Не больше 3 фото на вопрос.',
  here: 'Я на месте', hereDone: '«Я на месте»', geoDenied: 'Без геолокации',
  steps: { ordered: 'Заказал', received: 'Получил', paid: 'Оплатил', left: 'Ушёл' },
  receipt: 'Чек', receiptPhoto: 'Фото чека', receiptAmount: 'Сумма по чеку, ₸', receiptLimit: 'Чек до',
  submit: 'Отправить анкету', sending: 'Отправляем…',
  missing: 'Чтобы отправить, осталось:', missAnswers: (n) => `ответить на ${n} вопр.`, missReceipt: 'фото чека',
  missAmount: 'сумма чека', missSync: 'дождаться отправки данных',
  thanks: 'Анкета отправлена', thanksP: 'Спасибо! Координатор проверит визит. Если что-то нужно будет уточнить, вы увидите комментарий по этой же ссылке.',
  returned: 'Анкету вернули на доработку', check: 'Проверьте перед отправкой',
};

const ERR_RU = {
  comment_required: T.commentReq, photo_limit: T.photoLimit, visit_closed: T.closed, window_closed: T.late,
  incomplete: 'Анкета заполнена не полностью.', invalid_token: T.badLink,
};
const errText = (e) => ERR_RU[e?.message] || 'Ошибка. Попробуйте ещё раз.';

// opts.client: otro backend con la misma forma que sb (rpc + storage); lo usa el modo demo.
// opts.demo: muestra la franja «ДЕМО», no pide la ubicación real y empieza siempre de cero.
export async function startGuest(root, token, opts = {}) {
  const db = opts.client || sb;
  const demo = !!opts.demo;
  const draftKey = `tg-draft:${token}`;
  if (demo) {
    for (const k of [draftKey, `tg-thumbs:${token}`, `tg-queue:${token}`]) localStorage.removeItem(k);
    for (const p of await listPending(token).catch(() => [])) await removePending(p.id).catch(() => {});
  }
  const scoped = { getItem: (k) => localStorage.getItem(`${k}:${token}`), setItem: (k, v) => localStorage.setItem(`${k}:${token}`, v) };
  let data = null;          // respuesta de tg_guest_get_visit
  let answers = new Map();  // item_no → {value, comment, minutes}
  let thumbs = loadJson(`tg-thumbs:${token}`, {}); // photo_id → dataURL
  let screen = 'start';     // start | q | receipt | summary | thanks
  let qi = 0;               // índice de pregunta 0..24
  let pending = [];         // fotos sin subir
  let timer = null;
  let flashMsg = '';
  let submitting = false;

  const queue = createQueue(scoped, sendOp);

  root.className = 'guest';
  root.innerHTML = '';

  // ---------- datos ----------
  async function load() {
    const { data: d, error } = await db.rpc('tg_guest_get_visit', { p_token: token });
    if (error) {
      if (isNetworkError(error) && localStorage.getItem(draftKey)) { data = loadJson(draftKey, null).data; }
      else if (error.message === 'invalid_token') { return showNotFound(root); } // enlace falso o ajeno: la página «no existe»
      else { return msg(T.loadErr); }
    } else {
      data = d;
    }
    if (!data) return msg(T.loadErr);
    if (data.state === 'closed') return msg(T.closed);
    if (data.state === 'late') return msg(T.late);
    answers = new Map((data.answers || []).map((a) => [a.item_no, { value: a.value, comment: a.comment || '', minutes: a.minutes }]));
    const local = loadJson(draftKey, null);
    if (local?.answers) for (const [k, v] of local.answers) answers.set(Number(k), v); // el borrador local gana (puede tener cambios sin enviar)
    pending = await listPending(token).catch(() => []);
    if (data.visit.status === 'review') screen = 'thanks';
    saveDraft();
    render();
    flush();
  }

  function saveDraft() {
    localStorage.setItem(draftKey, JSON.stringify({ data, answers: [...answers.entries()] }));
  }

  async function sendOp(op) {
    let r;
    if (op.kind === 'answer') r = await db.rpc('tg_guest_save_answer', { p_token: token, p_item_no: op.item_no, p_value: op.value, p_comment: op.comment || null, p_minutes: op.minutes ?? null });
    else if (op.kind === 'step') r = await db.rpc('tg_guest_mark_step', { p_token: token, p_step: op.step, p_at: op.at ?? null });
    else if (op.kind === 'checkin') r = await db.rpc('tg_guest_checkin', { p_token: token, p_lat: op.lat, p_lng: op.lng, p_accuracy: op.accuracy, p_at: op.at ?? null });
    else if (op.kind === 'receipt') r = await db.rpc('tg_guest_set_receipt', { p_token: token, p_amount: op.amount });
    if (r?.error) {
      if (isNetworkError(r.error)) throw r.error;
      flash(errText(r.error)); // error del servidor: no se reintenta
    }
  }

  // Un solo envío a la vez; si piden otro mientras corre, se repite al terminar.
  let flushing = null, flushAgain = false;
  function flush() {
    if (flushing) { flushAgain = true; return flushing; }
    flushing = doFlush().finally(() => {
      flushing = null;
      if (flushAgain) { flushAgain = false; flush(); }
    });
    return flushing;
  }

  async function doFlush() {
    if (!navigator.onLine) return renderStatus();
    const before = queue.size() + pending.length;
    await queue.flush();
    for (const p of [...pending]) {
      let kind = null;
      try { await uploadPending(p); } catch (e) { kind = classifyUploadError(e, navigator.onLine); }
      if (kind === 'slot') {
        // La ranura venció (más de 2 h sin red) o el archivo no llegó: se pide una nueva una vez.
        await releaseSlot(p);
        p.slot = null;
        await putPending(p).catch(() => {});
        try { await uploadPending(p); kind = null; } catch (e) { kind = classifyUploadError(e, navigator.onLine); }
      }
      if (kind === 'network') break;
      if (kind === 'slot' || kind === 'fatal') { flash('Не удалось загрузить фото — сделайте его ещё раз.'); await dropPending(p.id); render(); }
    }
    renderStatus();
    // En el resumen, el botón «Отправить» depende de que no quede nada pendiente.
    if (screen === 'summary' && !submitting && before !== queue.size() + pending.length) render();
  }

  async function releaseSlot(p) {
    if (!p.slot) return;
    await db.rpc('tg_guest_delete_photo', { p_token: token, p_photo_id: p.slot.photo_id }).catch(() => {});
  }

  async function uploadPending(p) {
    let slot = p.slot;
    if (!slot) {
      const r = await db.rpc('tg_guest_photo_slot', { p_token: token, p_item_no: p.item_no, p_sha256: p.sha256, p_exif_taken_at: p.exif_taken_at });
      if (r.error) throw r.error;
      slot = r.data;
      p.slot = slot;
      await putPending(p);
    }
    const up = await db.storage.from(PHOTO_BUCKET).upload(slot.path, p.blob, { contentType: 'image/jpeg', upsert: false });
    if (up.error && !/exists|duplicate/i.test(up.error.message)) throw up.error;
    const c = await db.rpc('tg_guest_confirm_photo', { p_token: token, p_photo_id: slot.photo_id });
    if (c.error) throw c.error;
    if (!pending.some((x) => x.id === p.id)) { await releaseSlot(p); return; } // la quitaron mientras subía
    thumbs[slot.photo_id] = p.thumb;
    localStorage.setItem(`tg-thumbs:${token}`, JSON.stringify(thumbs));
    data.photos.push({ id: slot.photo_id, item_no: p.item_no });
    await dropPending(p.id);
    saveDraft();
    render();
  }

  async function dropPending(id) {
    pending = pending.filter((x) => x.id !== id);
    await removePending(id).catch(() => {});
  }

  // ---------- acciones ----------
  function setAnswer(item_no, patch) {
    const cur = answers.get(item_no) || { value: null, comment: '', minutes: null };
    const next = { ...cur, ...patch };
    answers.set(item_no, next);
    saveDraft();
    if (next.value && (next.value === 'yes' || (next.comment || '').trim())) {
      queue.enqueue({ kind: 'answer', item_no, value: next.value, comment: next.comment, minutes: next.minutes });
      flush();
    }
  }

  function checkin() {
    const done = (lat, lng, accuracy) => {
      data.visit.checkin_at = data.visit.checkin_at || new Date().toISOString();
      data.visit.checkin_geo = lat != null;
      queue.enqueue({ kind: 'checkin', lat, lng, accuracy, at: data.visit.checkin_at });
      saveDraft(); render(); flush();
    };
    if (demo) return done(0, 0, 0); // en la demo no se pide la ubicación real
    if (!navigator.geolocation) return done(null, null, null);
    navigator.geolocation.getCurrentPosition(
      (pos) => done(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
      () => done(null, null, null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  function markStep(step) {
    const col = `${step}_at`;
    if (data.visit[col]) return;
    data.visit[col] = new Date().toISOString();
    queue.enqueue({ kind: 'step', step, at: data.visit[col] }); // hora real del toque, aunque no haya red
    saveDraft(); render(); flush();
  }

  async function addPhoto(item_no, file) {
    const count = photosFor(item_no).length;
    if (count >= (item_no == null ? 1 : 3)) return flash(T.photoLimit);
    try {
      const prepared = await preparePhoto(file);
      const p = { id: crypto.randomUUID(), token, item_no, ...prepared };
      await putPending(p);
      pending.push(p);
      render();
      flush();
    } catch { flash('Не удалось обработать фото.'); }
  }

  async function removePhoto(id) {
    const pend = pending.find((p) => p.id === id);
    if (pend) { await dropPending(id); await releaseSlot(pend); return render(); }
    const r = await db.rpc('tg_guest_delete_photo', { p_token: token, p_photo_id: id });
    if (r.error) return flash(isNetworkError(r.error) ? 'Нет сети — попробуйте позже.' : errText(r.error));
    data.photos = data.photos.filter((p) => p.id !== id);
    saveDraft(); render();
  }

  async function submit(btn) {
    submitting = true;
    btn.disabled = true; btn.textContent = T.sending;
    const fail = (text) => { submitting = false; btn.disabled = false; btn.textContent = T.submit; flash(text); };
    // Primero se envía TODO lo pendiente (también lo editado durante un envío anterior).
    const empty = await drain(flush, () => queue.size() + pending.length);
    if (!empty) return fail('Нет сети. Ответы сохранены — попробуйте ещё раз.');
    const r = await db.rpc('tg_guest_submit', { p_token: token });
    if (r.error) return fail(isNetworkError(r.error) ? 'Нет сети. Ответы сохранены — попробуйте ещё раз.' : errText(r.error));
    submitting = false;
    data.visit.status = 'review';
    data.visit.score_pct = r.data.score_pct;
    saveDraft();
    screen = 'thanks';
    render();
  }

  // ---------- vistas ----------
  const items = () => data.items;
  const photosFor = (item_no) => [
    ...data.photos.filter((p) => p.item_no === item_no).map((p) => ({ id: p.id, src: thumbs[p.id], up: true })),
    ...pending.filter((p) => p.item_no === item_no).map((p) => ({ id: p.id, src: p.thumb, up: false })),
  ];
  const answered = () => items().filter((i) => {
    const a = answers.get(i.item_no);
    return a?.value && (a.value === 'yes' || (a.comment || '').trim());
  });
  const missing = () => {
    const m = [];
    const left = items().length - answered().length;
    if (left) m.push(T.missAnswers(left));
    if (!photosFor(null).length) m.push(T.missReceipt);
    if (data.visit.receipt_amount == null) m.push(T.missAmount);
    if (queue.size() || pending.length) m.push(T.missSync);
    return m;
  };

  function shell(inner, foot, pill) {
    return `${demo ? '<div class="g-demo">ДЕМО · так анкету видит гость. Ничего не сохраняется.</div>' : ''}
      <div class="g-status"><span id="g-sync"></span></div>
      <header class="g-bar"><img src="shared/logo-oro.svg" alt="Кофе Репаблик"><span class="pill">${esc(pill || 'RU')}</span></header>
      ${data.visit.status === 'returned' ? `<div class="g-returned"><b>${T.returned}</b><p>${esc(data.visit.review_comment || '')}</p></div>` : ''}
      <main class="g-body">${inner}</main>
      <footer class="g-foot">${foot}</footer>
      <div class="g-toast" id="g-toast">${esc(flashMsg)}</div>`;
  }

  function viewStart() {
    const v = data.visit;
    const elapsed = v.checkin_at ? Math.max(0, Math.round((Date.now() - Date.parse(v.checkin_at)) / 60000)) : 0;
    const steps = Object.entries(T.steps).map(([k, label]) =>
      `<button class="step ${v[`${k}_at`] ? 'on' : ''}" data-step="${k}" ${v.checkin_at ? '' : 'disabled'}>${label}${v[`${k}_at`] ? `<small>${fmtTime(v[`${k}_at`]).slice(-5)}</small>` : ''}</button>`).join('');
    return shell(`
      <p class="eyebrow">Тайный гость</p>
      <h1>Здравствуйте! Сегодня вы — тайный гость</h1>
      <p class="soft">Ведите себя как обычный посетитель. Никому из команды не говорите о визите. Анкету можно заполнять по ходу визита — ответы сохраняются сами.</p>
      <section class="card">
        <h3>Задание</h3>
        <div class="kv"><span>Заведение</span><span>${esc(data.location?.name)}${data.location?.address ? ` · ${esc(data.location.address)}` : ''}</span></div>
        <div class="kv"><span>Окно визита</span><span>${fmtTime(v.window_start)} – ${new Date(v.window_start).toDateString() === new Date(v.window_end).toDateString() ? fmtTime(v.window_end).slice(-5) : fmtTime(v.window_end)}</span></div>
        ${v.order_text ? `<div class="kv"><span>Заказ</span><span>${esc(v.order_text)}</span></div>` : ''}
        ${v.receipt_limit != null ? `<div class="kv"><span>${T.receiptLimit}</span><span>${fmtMoney(v.receipt_limit)}</span></div>` : ''}
        ${v.special_task ? `<div class="kv"><span>Спецзадание</span><span>${esc(v.special_task)}</span></div>` : ''}
        ${v.legend ? `<div class="kv"><span>Легенда</span><span>${esc(v.legend)}</span></div>` : ''}
      </section>
      <section class="card">
        <h3>Хронометраж</h3>
        ${v.checkin_at
          ? `<div class="geo">${v.checkin_geo === false ? `⚠ ${T.geoDenied}` : `<span class="dot"></span>${T.hereDone} · ${fmtTime(v.checkin_at).slice(-5)}`}</div>
             <div class="timer"><b id="g-timer">${elapsed}</b><span class="soft">мин на точке</span></div>`
          : `<button class="btn btn-ghost" id="g-here">📍 ${T.here}</button>`}
        <div class="steps">${steps}</div>
      </section>`,
      `<button class="btn btn-gold" id="g-open">${T.start}</button>`, `Визит`);
  }

  function viewQuestion() {
    const it = items()[qi];
    const a = answers.get(it.item_no) || {};
    const total = items().length;
    const v = data.visit;
    const threshold = it.item_no === 3 ? v.threshold_03 : it.item_no === 9 ? v.threshold_09 : null;
    const text = esc(it.text).replace('___', threshold != null ? `<b>${threshold}</b>` : '___');
    const ph = photosFor(it.item_no);
    const needComment = (a.value === 'no' || a.value === 'na') && !(a.comment || '').trim();
    return shell(`
      <div class="meta"><span>${String(it.block_no).padStart(2, '0')} · ${esc(it.block_title)}</span><span>${it.item_no} / ${total}</span></div>
      <div class="progress"><i style="width:${Math.round((answered().length / total) * 100)}%"></i></div>
      <p class="q">${text}</p>
      ${it.kind === 'special' && v.special_task ? `<p class="special">Задание: ${esc(v.special_task)}</p>` : ''}
      ${it.kind === 'minutes' ? `<label class="minutes">${T.minutes} <input id="g-min" type="number" inputmode="numeric" min="0" max="240" value="${a.minutes ?? ''}"></label>` : ''}
      <div class="ans">
        ${['yes', 'no', 'na'].map((k) => `<button data-ans="${k}" class="${a.value === k ? `sel ${k}` : ''}">${T[k]}</button>`).join('')}
      </div>
      <textarea id="g-comment" class="field ${needComment ? 'need' : ''}" rows="3" placeholder="${T.commentPh}${a.value === 'no' || a.value === 'na' ? ' (обязательно)' : ''}">${esc(a.comment || '')}</textarea>
      ${needComment ? `<p class="hint">${T.commentReq}</p>` : ''}
      <div class="photos">
        ${ph.map((p) => `<div class="ph ${p.up ? '' : 'wait'}">${p.src ? `<img src="${p.src}" alt="">` : 'фото'}<button data-del="${p.id}" aria-label="Удалить фото">×</button></div>`).join('')}
        ${ph.length < 3 ? `<label class="ph add">${T.addPhoto}<input type="file" accept="image/*" capture="environment" data-photo="${it.item_no}" hidden></label>` : ''}
      </div>`,
      `<div class="nav2"><button class="btn btn-ghost" id="g-prev">${T.back}</button><button class="btn btn-gold" id="g-next">${qi === total - 1 ? T.receipt + ' →' : T.next}</button></div>`,
      `${it.item_no} / ${total}`);
  }

  function viewReceipt() {
    const ph = photosFor(null);
    const v = data.visit;
    return shell(`
      <p class="eyebrow">${T.receipt}</p>
      <h2>${T.receiptPhoto}</h2>
      <p class="soft">Сфотографируйте чек целиком, чтобы были видны дата и сумма.</p>
      <div class="photos big">
        ${ph.map((p) => `<div class="ph ${p.up ? '' : 'wait'}">${p.src ? `<img src="${p.src}" alt="">` : 'чек'}<button data-del="${p.id}" aria-label="Удалить фото">×</button></div>`).join('')}
        ${ph.length ? '' : `<label class="ph add">📷<input type="file" accept="image/*" capture="environment" data-photo="receipt" hidden></label>`}
      </div>
      <label class="amount">${T.receiptAmount}<input id="g-amount" type="number" inputmode="decimal" min="0" value="${v.receipt_amount ?? ''}"></label>
      ${v.receipt_limit != null ? `<p class="soft">${T.receiptLimit}: ${fmtMoney(v.receipt_limit)}</p>` : ''}`,
      `<div class="nav2"><button class="btn btn-ghost" id="g-prev">${T.back}</button><button class="btn btn-gold" id="g-next">${T.toSummary}</button></div>`, T.receipt);
  }

  function viewSummary() {
    const list = items().map((i) => ({ item_no: i.item_no, value: answers.get(i.item_no)?.value })).filter((a) => a.value);
    const s = computeScore(list);
    const blocks = blockScores(list, items());
    const titles = new Map(items().map((i) => [i.block_no, i.block_title]));
    const miss = missing();
    const pct = s.pct ?? 0;
    return shell(`
      <p class="eyebrow">${T.check}</p>
      <div class="score">
        <div class="ring" style="--p:${pct}"><span>${s.pct == null ? '—' : `${String(s.pct).replace('.', ',')}%`}</span></div>
        <p class="soft">${s.yes} — ДА<br>${s.no} — НЕТ<br>${s.na} — не было ситуации</p>
      </div>
      <section class="card blocks">
        ${blocks.map((b) => `<button class="kv kv-btn" data-block="${b.block_no}"><span>${String(b.block_no).padStart(2, '0')} ${esc(titles.get(b.block_no))}</span><span class="${b.total && b.yes === b.total ? 'ok' : b.yes < b.total ? 'ko' : ''}">${b.yes}/${b.total}</span></button>`).join('')}
      </section>
      <section class="card">
        <h3>${T.receipt}</h3>
        <div class="kv"><span>${T.receiptPhoto}</span><span class="${photosFor(null).length ? 'ok' : 'ko'}">${photosFor(null).length ? 'загружено' : 'нет'}</span></div>
        <div class="kv"><span>Сумма</span><span>${fmtMoney(data.visit.receipt_amount)}</span></div>
      </section>
      ${miss.length ? `<p class="hint">${T.missing} ${miss.join(', ')}.</p>` : ''}`,
      `<div class="nav2"><button class="btn btn-ghost" id="g-prev">${T.back}</button><button class="btn btn-gold" id="g-submit" ${miss.length ? 'disabled' : ''}>${T.submit}</button></div>`, 'Итог');
  }

  function viewThanks() {
    return shell(`
      <div class="thanks"><div class="big-check">✓</div><h2>${T.thanks}</h2><p class="soft">${T.thanksP}</p></div>`,
      demo ? '<button class="btn btn-ghost" id="g-again">Пройти демо ещё раз</button>' : '', 'Готово');
  }

  function render() {
    clearInterval(timer);
    const html = { start: viewStart, q: viewQuestion, receipt: viewReceipt, summary: viewSummary, thanks: viewThanks }[screen]();
    root.innerHTML = html;
    bind();
    renderStatus();
    if (screen === 'start' && data.visit.checkin_at) {
      timer = setInterval(() => { const el = document.getElementById('g-timer'); if (el) el.textContent = Math.round((Date.now() - Date.parse(data.visit.checkin_at)) / 60000); }, 30000);
    }
  }

  function renderStatus() {
    const el = document.getElementById('g-sync');
    if (!el) return;
    const n = queue.size() + pending.length;
    el.className = n ? 'wait' : 'ok';
    el.textContent = n ? `⏳ ${T.waiting} (${n})` : `✓ ${T.saved}`;
  }

  function flash(text) {
    flashMsg = text;
    const el = document.getElementById('g-toast');
    if (el) { el.textContent = text; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 3500); }
  }

  function go(s, i) { screen = s; if (i != null) qi = i; render(); window.scrollTo(0, 0); }

  function bind() {
    const $ = (id) => document.getElementById(id);
    $('g-here')?.addEventListener('click', checkin);
    root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => markStep(b.dataset.step)));
    $('g-open')?.addEventListener('click', () => go('q', firstUnanswered()));
    root.querySelectorAll('[data-ans]').forEach((b) => b.addEventListener('click', () => {
      const it = items()[qi];
      setAnswer(it.item_no, { value: b.dataset.ans, comment: $('g-comment')?.value ?? '' });
      render();
    }));
    $('g-comment')?.addEventListener('change', (e) => setAnswer(items()[qi].item_no, { comment: e.target.value }));
    $('g-min')?.addEventListener('change', (e) => {
      const it = items()[qi];
      const minutes = e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value)));
      const threshold = it.item_no === 3 ? data.visit.threshold_03 : data.visit.threshold_09;
      const patch = { minutes };
      if (minutes != null && !answers.get(it.item_no)?.value) patch.value = suggestMinutesAnswer(minutes, threshold);
      setAnswer(it.item_no, patch);
      render();
    });
    root.querySelectorAll('[data-photo]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.files?.[0];
      if (f) addPhoto(inp.dataset.photo === 'receipt' ? null : Number(inp.dataset.photo), f);
    }));
    root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => removePhoto(b.dataset.del)));
    $('g-amount')?.addEventListener('change', (e) => {
      const amount = e.target.value === '' ? null : Number(e.target.value);
      if (amount == null || amount < 0) return;
      data.visit.receipt_amount = amount;
      queue.enqueue({ kind: 'receipt', amount });
      saveDraft(); flush();
    });
    root.querySelectorAll('[data-block]').forEach((b) => b.addEventListener('click', () => go('q', items().findIndex((i) => i.block_no === Number(b.dataset.block)))));
    $('g-prev')?.addEventListener('click', () => {
      if (screen === 'q') return qi === 0 ? go('start') : go('q', qi - 1);
      if (screen === 'receipt') return go('q', items().length - 1);
      if (screen === 'summary') return go('receipt');
    });
    $('g-next')?.addEventListener('click', () => {
      if (screen === 'q') {
        const it = items()[qi];
        const a = answers.get(it.item_no);
        const c = $('g-comment')?.value ?? '';
        if (a?.value && c !== (a.comment || '')) setAnswer(it.item_no, { comment: c });
        const now = answers.get(it.item_no);
        if ((now?.value === 'no' || now?.value === 'na') && !(now.comment || '').trim()) return flash(T.commentReq);
        return qi === items().length - 1 ? go('receipt') : go('q', qi + 1);
      }
      if (screen === 'receipt') return go('summary');
    });
    $('g-submit')?.addEventListener('click', (e) => submit(e.currentTarget));
    $('g-again')?.addEventListener('click', () => location.reload());
  }

  function firstUnanswered() {
    const done = new Set(answered().map((i) => i.item_no));
    const i = items().findIndex((it) => !done.has(it.item_no));
    return i === -1 ? 0 : i;
  }

  function msg(text) {
    root.className = 'guest screen-msg';
    root.innerHTML = `<img src="shared/logo-oro.svg" alt="Кофе Репаблик" class="boot-logo"><p>${esc(text)}</p>`;
  }

  // Reintento automático: muchos teléfonos siguen «online» con una red que no funciona,
  // así que no basta el evento 'online'.
  window.addEventListener('online', flush);
  window.addEventListener('pageshow', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
  setInterval(() => { if (queue.size() + pending.length > 0) flush(); }, 20000);
  await load();
}

function loadJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
