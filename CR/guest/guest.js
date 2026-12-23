// Anketa del cliente misterioso (тайный гость). Todo el texto visible está en ruso.
// v2 (19-12-2026): arranca directo en las preguntas; sin GPS ni cronómetro; 31 preguntas con peso,
// tercera opción propia y reglas de comentario y foto (Excel «ТЗ для коддинга»).
import { sb, esc, isNetworkError, fmtMoney, periodText } from '../shared/sb.js?v=11';
import { PHOTO_BUCKET } from '../shared/config.js?v=4';
import { createQueue } from '../shared/offlineQueue.js';
import { suggestMinutesAnswer, commentRequired, photoRequired, minutesRequired, missingItems, altAllowed } from '../shared/score.js?v=12';
import { preparePhoto } from './photos.js';
import { putPending, listPending, removePending } from './idb.js';
import { showNotFound } from '../shared/notfound.js';
import { drain, classifyUploadError } from './sync.js';
import { enableInstall, install, currentPlan, rememberVisit } from '../shared/install.js?v=2';

const T = {
  closed: 'Визит закрыт. Спасибо за помощь!',
  late: 'Время визита истекло. Если вы уже были в заведении, свяжитесь с координатором.',
  loadErr: 'Не удалось загрузить анкету. Проверьте интернет и обновите страницу.',
  loading: 'Загружаем анкету…', retry: 'Повторить',
  saved: 'Сохранено', waiting: 'Ждёт сети',
  next: 'Далее', back: 'Назад', toReceipt: 'К чеку', toSummary: 'К итогу',
  yes: 'Да', no: 'Нет',
  comment: 'Комментарий', required: 'обязательно', optional: 'по желанию',
  commentPh: 'Опишите, что вы увидели',
  commentReq: 'Напишите комментарий: при ответе «Нет» он обязателен.',
  minutes: 'Сколько минут прошло?', minutesReq: 'Укажите, сколько минут прошло.',
  photo: 'Сделайте фото', photoMore: 'Добавить ещё фото', photoReqNo: 'обязательно при ответе «Нет»',
  photoLimit: 'Не больше 3 фото на вопрос.', notPhoto: 'Выберите фотографию (снимок с камеры или из галереи).',
  badAmount: 'Укажите сумму по чеку числом, например 1850.', commentLong: 'Комментарий слишком длинный: не больше 1000 символов.',
  receipt: 'Чек', receiptPhoto: 'Фото чека', receiptHint: 'Сфотографируйте чек целиком, чтобы были видны дата и сумма.',
  receiptAmount: 'Сумма по чеку, ₽', receiptLimit: 'Чек до',
  install: 'Добавить значок на экран', installP: 'Чтобы вернуться к анкете в одно касание', installDemo: 'В демо значок не устанавливается.',
  submit: 'Отправить анкету', sending: 'Отправляем…',
  missing: 'Чтобы отправить анкету, осталось:', missSync: 'дождаться отправки данных',
  missReceipt: 'фото чека', missAmount: 'сумма по чеку', missName: 'ваше имя (на странице с вопросом 1)', nameReq: 'Напишите ваше имя.',
  name: 'Ваше имя', namePh: 'Как к вам обращаться', nameLong: 'Имя слишком длинное: не больше 80 символов.',
  thanks: 'Анкета отправлена', thanksP: 'Спасибо! Координатор проверит визит. Если что-то нужно будет уточнить, вы увидите комментарий по этой же ссылке.',
  returned: 'Анкету вернули на доработку', check: 'Проверьте перед отправкой',
  task: 'Задание', taskPlace: 'Заведение', taskWindow: 'Когда', taskOrder: 'Заказ', taskSpecial: 'Спецзадание', taskLegend: 'Легенда',
  needWord: { answer: 'ответ', comment: 'комментарий', minutes: 'минуты', photo: 'фото' },
};

const ERR_RU = {
  name_too_long: T.nameLong, comment_required: T.commentReq, minutes_required: T.minutesReq, photo_limit: T.photoLimit, comment_too_long: T.commentLong,
  visit_closed: T.closed, window_closed: T.late, incomplete: 'Анкета заполнена не полностью.',
};
const errText = (e) => ERR_RU[e?.message] || 'Ошибка. Попробуйте ещё раз.';

const ICON = {
  camera: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M17 11.5l2.2-3.3A3 3 0 0 1 21.7 7h4.6a3 3 0 0 1 2.5 1.2l2.2 3.3H37a5 5 0 0 1 5 5V35a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5V16.5a5 5 0 0 1 5-5h6z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><circle cx="24" cy="25" r="7.5" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="35.5" cy="17.5" r="1.8" fill="currentColor"/></svg>',
  yes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  no: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
  na: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
  task: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8l1 2h2v15H5V6h2l1-2z M8.5 11.5h7 M8.5 15.5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
// Íconos de línea de las etapas (del modelo Codex).
const LINE = {
  cup: 'M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z M17 9h2a3 3 0 0 1 0 6h-2M7 3v2m6-2v2',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  food: 'M2 18h20M4 17a8 8 0 0 1 16 0M12 9V5m-2 0h4M5 21h14',
  star: 'M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M4 2v4M2 4h4',
  heart: 'M12 21L3 12C-2 4 7 0 12 7c5-7 14-3 9 5Z',
  pay: 'M3 5h18v14H3zM3 10h18M6 15h4',
  list: 'M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  receipt: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
};
const line = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${LINE[k]}"/></svg>`;
// Seis etapas de la visita: solo ordenan la pantalla, no cambian el puntaje.
const STAGES = [
  { title: 'Встреча', from: 1, to: 3, icon: 'cup' },
  { title: 'Меню', from: 4, to: 7, icon: 'book' },
  { title: 'Заказ', from: 8, to: 13, icon: 'food' },
  { title: 'Чистота и уют', from: 14, to: 20, icon: 'star' },
  { title: 'Сервис и блюда', from: 21, to: 26, icon: 'heart' },
  { title: 'Завершение', from: 27, to: 31, icon: 'pay' },
];
const stageOf = (n) => STAGES.find((st) => n >= st.from && n <= st.to) || STAGES[STAGES.length - 1];

// opts.client: otro backend con la misma forma que sb (rpc + storage); lo usa el modo demo.
// opts.demo: muestra la franja «ДЕМО» y empieza siempre de cero.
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
  let screen = 'q';         // q | receipt | summary (revisión) | thanks
  let menuOpen = false;
  let qi = 0;               // índice de pregunta
  let pending = [];         // fotos sin subir
  let taskOpen = false;
  let flashMsg = '';
  let submitting = false;

  const queue = createQueue(scoped, sendOp);

  root.className = 'guest';
  root.innerHTML = '';

  // ---------- datos ----------
  async function load() {
    msg(T.loading);
    const { data: d, error } = await db.rpc('tg_guest_get_visit', { p_token: token });
    if (error) {
      if (isNetworkError(error) && localStorage.getItem(draftKey)) { data = loadJson(draftKey, null).data; }
      else if (error.message === 'invalid_token') { return showNotFound(root); } // enlace falso o ajeno: la página «no existe»
      else { return msg(T.loadErr, true); }
    } else {
      data = d;
    }
    if (!data) return msg(T.loadErr, true);
    if (!demo) offerInstall(); // solo con un enlace válido: la página 404 no debe anunciar una app
    if (data.state === 'closed') return msg(T.closed);
    if (data.state === 'late') return msg(T.late);
    answers = new Map((data.answers || []).map((a) => [a.item_no, { value: a.value, comment: a.comment || '', minutes: a.minutes }]));
    const server = new Map(answers);
    const local = loadJson(draftKey, null);
    if (local?.answers) for (const [k, v] of local.answers) answers.set(Number(k), v); // el borrador local gana (puede tener cambios sin enviar)
    // Lo que quedó en el teléfono distinto de lo guardado en el servidor se vuelve a enviar.
    for (const [n, a] of answers) {
      const s0 = server.get(n);
      const same = s0 && s0.value === a.value && (s0.comment || '') === (a.comment || '') && (s0.minutes ?? null) === (a.minutes ?? null);
      const it = data.items.find((i) => i.item_no === n);
      if (!same && it && a.value && sendable(it, a)) queue.enqueue({ kind: 'answer', item_no: n, value: a.value, comment: a.comment, minutes: a.minutes });
    }
    pending = await listPending(token).catch(() => []);
    if (data.visit.status === 'review') screen = 'thanks';
    else qi = firstUnanswered();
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
    else if (op.kind === 'receipt') r = await db.rpc('tg_guest_set_receipt', { p_token: token, p_amount: op.amount });
    else if (op.kind === 'name') r = await db.rpc('tg_guest_set_name', { p_token: token, p_name: op.name });
    else return; // operaciones viejas (llegada / tiempos) de una versión anterior: se descartan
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
  const itemOf = (item_no) => data.items.find((i) => i.item_no === item_no);

  // Se manda al servidor solo cuando la respuesta cumple las reglas (si no, quedaría rechazada).
  const sendable = (it, a) => a.value
    && !(commentRequired(it, a.value) && !(a.comment || '').trim())
    && !(minutesRequired(it, a.value) && a.minutes == null);

  function setAnswer(item_no, patch) {
    const cur = answers.get(item_no) || { value: null, comment: '', minutes: null };
    const next = { ...cur, ...patch };
    answers.set(item_no, next);
    saveDraft();
    if (sendable(itemOf(item_no), next)) {
      queue.enqueue({ kind: 'answer', item_no, value: next.value, comment: next.comment, minutes: next.minutes });
      flush();
    }
  }

  async function addPhoto(item_no, file) {
    if (!file.type || !file.type.startsWith('image/')) return flash(T.notPhoto);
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
  const missing = () => missingItems(items(), answers, (n) => photosFor(n).length);
  const hasAnswer = (i) => { const v = answers.get(i.item_no)?.value; return !!v && (v !== 'na' || altAllowed(i, answers)); };
  const answeredCount = () => items().filter(hasAnswer).length;

  function taskPanel() {
    const v = data.visit;
    const rows = [
      [T.taskPlace, `${esc(data.location?.name)}${data.location?.address ? ` · ${esc(data.location.address)}` : ''}`],
      [T.taskWindow, periodText(v.window_start, v.window_end)],
      v.receipt_limit != null ? [T.receiptLimit, fmtMoney(v.receipt_limit)] : null,
      v.special_task ? [T.taskSpecial, esc(v.special_task)] : null,
    ].filter(Boolean);
    return `<div class="g-task ${taskOpen ? 'open' : ''}">
      <button class="g-task-btn" id="g-task" aria-expanded="${taskOpen}"><span class="ic">${ICON.task}</span>${T.task}<span class="chev">${ICON.chev}</span></button>
      ${taskOpen ? `<dl class="g-task-body">${rows.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>` : ''}
    </div>`;
  }

  // El cliente escribe su nombre (la Dirección ya no elige al cliente al crear la visita).
  function nameField() {
    const n = data.visit.guest_name || '';
    return `<label class="g-field g-name ${n.trim() ? '' : 'need'}"><span class="lbl">${T.name} <em class="req">${T.required}</em></span><input id="g-name" maxlength="80" autocomplete="name" placeholder="${T.namePh}" value="${esc(n)}"></label>`;
  }

  const isDone = (n) => !missingItems([itemOf(n)], answers, (k) => photosFor(k).length).length;

  function stageMenu() {
    const cur = screen === 'q' ? items()[qi].item_no : null;
    return `<div class="g-menu" id="g-menu"><div class="g-sheet" role="dialog" aria-label="Этапы визита">
      <h3>Этапы визита</h3>
      ${STAGES.map((st) => {
        // Solo las preguntas de esta visita (sin спецзадание no hay pregunta 31).
        const nos = items().map((i) => i.item_no).filter((n) => n >= st.from && n <= st.to);
        const done = nos.filter(isDone).length;
        const first = nos.find((n) => !isDone(n)) ?? nos[0];
        return `<button class="st-btn ${cur && cur >= st.from && cur <= st.to ? 'on' : ''}" data-goto="${first}">${line(st.icon)}<span>${st.title}</span><em>${done} / ${nos.length}</em></button>`;
      }).join('')}
      <button class="st-btn" data-screen="receipt">${line('receipt')}<span>${T.receipt}</span><em>${photosFor(null).length && data.visit.receipt_amount != null ? '✓' : ''}</em></button>
      <button class="st-btn" data-screen="summary">${line('list')}<span>Проверить ответы</span></button>
      <button class="btn btn-ghost" id="g-menu-close">Закрыть</button>
    </div></div>`;
  }

  function shell(inner, foot) {
    const total = items().length;
    const done = answeredCount();
    const title = screen === 'thanks' ? 'Спасибо за визит!' : 'Мой визит';
    const sub = screen === 'thanks' ? 'Ответы отправлены. Можно закрыть страницу.' : 'Поделитесь впечатлениями о кофейне.';
    return `${demo ? '<div class="g-demo">ДЕМО · так видит гость · ничего не сохраняется</div>' : ''}
      <header class="g-top">
        <img src="shared/logo-turquesa.svg" alt="Кофе Репаблик"><span id="g-sync" class="g-sync"></span>
      </header>
      <section class="hero"><b>${esc(data.location?.name || 'Кофе Репаблик')}</b><h1>${title}</h1><p>${sub}</p></section>
      ${data.visit.status === 'returned' ? `<div class="g-returned"><b>${T.returned}</b><p>${esc(data.visit.review_comment || '')}</p></div>` : ''}
      ${screen !== 'thanks' ? taskPanel() : ''}
      ${screen === 'q' && qi === 0 ? installButton() + nameField() : ''}
      <main class="g-body">${inner}</main>
      ${screen !== 'thanks' ? `<p class="g-privacy">${done} / ${total}</p>` : ''}
      ${foot ? `<footer class="g-foot">${foot}</footer>` : ''}
      ${menuOpen ? stageMenu() : ''}
      <div class="g-toast" id="g-toast">${esc(flashMsg)}</div>`;
  }

  let installOffered = false;
  function offerInstall() {
    rememberVisit(token, localStorage);
    if (installOffered) return;
    installOffered = true;
    enableInstall({
      manifest: 'visit.webmanifest', appleIcon: 'shared/visit-icon-180.png', title: 'Мой визит',
      // No se redibuja mientras la persona escribe su nombre.
      changed: () => { if (data && screen === 'q' && qi === 0 && !document.activeElement?.matches('input,textarea')) render(); },
    });
  }

  function installButton() {
    if (!demo && currentPlan() === 'none') return '';
    return `<button class="g-install" id="g-install"><img src="shared/visit-icon-192.png" alt=""><span><b>${T.install}</b><small>${T.installP}</small></span></button>`;
  }

  function photoCard(item_no, required, optionalLabel) {
    const ph = photosFor(item_no);
    const max = item_no == null ? 1 : 3;
    const key = item_no == null ? 'receipt' : item_no;
    if (ph.length) required = false; // ya hay una foto: las siguientes son opcionales
    return `<div class="g-photos">
      ${ph.map((p) => `<div class="ph ${p.up ? '' : 'wait'}">${p.src ? `<img src="${p.src}" alt="Фото">` : ''}<button data-del="${p.id}" aria-label="Удалить фото">×</button></div>`).join('')}
      ${ph.length < max ? `<label class="cam ${required ? 'req' : ''} ${ph.length ? 'more' : ''}">
        <span class="cam-ic">${ICON.camera}</span>
        <span class="cam-txt"><b>${ph.length ? T.photoMore : (item_no == null ? T.receiptPhoto : T.photo)}</b><small>${required ? T.required : (ph.length ? T.optional : optionalLabel)}</small></span>
        <input type="file" accept="image/*" capture="environment" data-photo="${key}" hidden>
      </label>` : ''}
    </div>`;
  }

  function viewQuestion() {
    const it = items()[qi];
    const a = answers.get(it.item_no) || {};
    const total = items().length;
    const v = data.visit;
    const threshold = it.item_no === 3 ? v.threshold_03 : it.item_no === 13 ? v.threshold_13 : null;
    const text = esc(it.text).replace('___', threshold != null ? `<b class="thr">${threshold}</b>` : (it.kind === 'special' ? '<b class="thr">…</b>' : '___'));
    const needComment = commentRequired(it, a.value);
    const commentMissing = needComment && !(a.comment || '').trim();
    const needMinutes = minutesRequired(it, a.value);
    const options = [['yes', T.yes], ['no', T.no], ...(altAllowed(it, answers) ? [['na', it.alt_label]] : [])];
    const photoTag = it.photo_rule === 'on_no' ? T.photoReqNo : T.optional;
    return shell(`
      <article class="q-card">
        <div class="q-head"><button class="stage" id="g-stage">${line('list')}${stageOf(it.item_no).title}</button><span class="q-num">Вопрос ${it.item_no} из ${total}</span></div>
        <div class="track"><i style="width:${Math.round((it.item_no / total) * 100)}%"></i></div>
        <p class="q">${text}</p>
        ${it.kind === 'special' && v.special_task ? `<div class="special"><span>${T.taskSpecial}</span>${esc(v.special_task)}</div>` : ''}
      </article>
      <div class="ans ${options.length === 3 ? 'three' : ''}">
        ${options.map(([k, label]) => `<button data-ans="${k}" class="a-${k} ${a.value === k ? 'sel' : ''}" aria-pressed="${a.value === k}"><span class="a-ic">${ICON[k]}</span><span>${esc(label)}</span></button>`).join('')}
      </div>
      ${it.kind === 'minutes' ? `<label class="g-field minutes ${needMinutes && a.minutes == null ? 'need' : ''}"><span class="lbl">${T.minutes}${needMinutes ? ` <em class="req">${T.required}</em>` : ''}</span><input id="g-min" type="number" inputmode="numeric" min="0" max="240" placeholder="0" value="${a.minutes ?? ''}"></label>` : ''}
      <label class="g-field ${commentMissing ? 'need' : ''}">
        <span class="lbl">${T.comment} <em class="${needComment ? 'req' : ''}">${needComment ? T.required : T.optional}</em></span>
        <textarea id="g-comment" rows="3" maxlength="1000" placeholder="${T.commentPh}">${esc(a.comment || '')}</textarea>
      </label>
      ${it.photo_rule !== 'none' ? photoCard(it.item_no, photoRequired(it, a.value), photoTag) : ''}`,
      `<div class="nav2"><button class="btn btn-ghost" id="g-prev" ${qi === 0 ? 'disabled' : ''}>${T.back}</button><button class="btn btn-main" id="g-next">${qi === total - 1 ? T.toReceipt : T.next}</button></div>`);
  }

  function viewReceipt() {
    const v = data.visit;
    return shell(`
      <article class="q-card">
        <div class="q-head"><button class="stage" id="g-stage">${line('list')}${T.receipt}</button></div>
        <p class="q">${T.receiptPhoto}</p>
        <p class="soft">${T.receiptHint}</p>
      </article>
      ${photoCard(null, true, T.required)}
      <label class="g-field amount"><span class="lbl">${T.receiptAmount} <em class="req">${T.required}</em></span><input id="g-amount" type="number" inputmode="decimal" min="0" placeholder="0" value="${v.receipt_amount ?? ''}"></label>
      ${v.receipt_limit != null ? `<p class="soft limit">${T.receiptLimit}: <b>${fmtMoney(v.receipt_limit)}</b></p>` : ''}`,
      `<div class="nav2"><button class="btn btn-ghost" id="g-prev">${T.back}</button><button class="btn btn-main" id="g-next">Проверить ответы</button></div>`);
  }

  // Revisión antes de enviar (como en Codex): todas las respuestas, lo que falta y el ticket.
  // La nota no se muestra al cliente misterioso: los pesos y el resultado solo los ve la Dirección.
  function viewSummary() {
    const miss = new Map(missing().map((m) => [m.item_no, m.need]));
    const extra = [];
    if (!photosFor(null).length) extra.push(T.missReceipt);
    if (data.visit.receipt_amount == null) extra.push(T.missAmount);
    if (!(data.visit.guest_name || '').trim()) extra.push(T.missName);
    if (queue.size() || pending.length) extra.push(T.missSync);
    const blocked = miss.size || extra.length;
    const filled = items().length - miss.size;
    const label = (it, a) => (a?.value === 'yes' ? T.yes : a?.value === 'no' ? T.no : a?.value === 'na' ? it.alt_label : '');
    return shell(`
      <article class="q-card">
        <div class="q-head"><button class="stage" id="g-stage">${line('list')}Проверка ответов</button><span class="q-num">Заполнено ${filled} из ${items().length}</span></div>
        <div class="track"><i style="width:${Math.round((filled / items().length) * 100)}%"></i></div>
        ${blocked ? `<p class="todo-h">${T.missing} ${[...[...miss.keys()].map((n) => `№${n}`), ...extra].join(', ')}.</p>` : '<p class="ready">Все ответы на месте — можно отправлять.</p>'}
        <div class="review">
        ${items().map((it) => {
          const a = answers.get(it.item_no) || {};
          const need = miss.get(it.item_no);
          const ph = photosFor(it.item_no);
          return `<button class="rv ${need ? 'bad' : ''}" data-goto="${it.item_no}">
            <span class="rv-q"><b>${it.item_no}.</b> ${esc(it.text).replace('___', String(it.item_no === 3 ? data.visit.threshold_03 : data.visit.threshold_13))}</span>
            <span class="rv-a ${a.value || ''}">${esc(label(it, a))}${a.minutes != null ? ` · ${a.minutes} мин` : ''}${need ? `<em>нужно: ${need.map((n) => T.needWord[n]).join(', ')}</em>` : ''}</span>
            ${a.comment ? `<span class="rv-c">${esc(a.comment)}</span>` : ''}
            ${ph.length ? `<span class="rv-ph">${ph.map((p) => (p.src ? `<img src="${p.src}" alt="">` : '')).join('')}</span>` : ''}
          </button>`;
        }).join('')}
        </div>
        <div class="kv"><span>${T.receiptPhoto}</span><span class="${photosFor(null).length ? 'ok' : 'ko'}">${photosFor(null).length ? 'загружено' : 'нет'}</span></div>
        <div class="kv"><span>Сумма</span><span>${fmtMoney(data.visit.receipt_amount)}</span></div>
      </article>`,
      `<div class="nav2"><button class="btn btn-ghost" id="g-prev">${T.back}</button><button class="btn btn-main" id="g-submit" ${blocked ? 'disabled' : ''}>${T.submit}</button></div>`);
  }

  function viewThanks() {
    return shell(`
      <div class="thanks"><div class="big-check">${ICON.yes}</div><h2>${T.thanks}</h2><p class="soft">${T.thanksP}</p></div>`,
      demo ? '<button class="btn btn-ghost" id="g-again">Пройти демо ещё раз</button>' : '');
  }

  function render() {
    const html = { q: viewQuestion, receipt: viewReceipt, summary: viewSummary, thanks: viewThanks }[screen]();
    root.className = 'guest'; // msg() deja la pantalla de aviso, que centra y encoge todo
    root.innerHTML = html;
    bind();
    renderStatus();
  }

  function renderStatus() {
    const el = document.getElementById('g-sync');
    if (!el) return;
    const n = queue.size() + pending.length;
    el.className = `g-sync ${n ? 'wait' : 'ok'}`;
    el.textContent = n ? `${T.waiting} (${n})` : T.saved;
  }

  function flash(text) {
    flashMsg = text;
    const el = document.getElementById('g-toast');
    if (el) { el.textContent = text; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 3500); }
  }

  function go(s, i) { screen = s; if (i != null) qi = i; render(); window.scrollTo(0, 0); }

  // Antes de salir de una pregunta: guardar el comentario escrito y exigir lo obligatorio.
  function saveName(value) {
    const name = value.trim();
    if (name === (data.visit.guest_name || '')) return;
    data.visit.guest_name = name;
    queue.enqueue({ kind: 'name', name });
    saveDraft(); flush();
  }

  function leaveQuestion() {
    const nameInput = document.getElementById('g-name'); // solo está en la página de la pregunta 1
    if (nameInput) {
      saveName(nameInput.value);
      if (!data.visit.guest_name) { flash(T.nameReq); nameInput.focus(); return false; }
    }
    const it = items()[qi];
    const a = answers.get(it.item_no);
    const c = document.getElementById('g-comment')?.value ?? '';
    if (a?.value && c !== (a.comment || '')) setAnswer(it.item_no, { comment: c });
    const now = answers.get(it.item_no);
    if (now?.value && commentRequired(it, now.value) && !(now.comment || '').trim()) { flash(T.commentReq); return false; }
    if (now?.value && minutesRequired(it, now.value) && now.minutes == null) { flash(T.minutesReq); return false; }
    return true;
  }

  function bind() {
    const $ = (id) => document.getElementById(id);
    $('g-task')?.addEventListener('click', () => { taskOpen = !taskOpen; render(); });
    $('g-stage')?.addEventListener('click', () => { if (screen !== 'q' || leaveQuestion()) { menuOpen = true; render(); } });
    $('g-menu-close')?.addEventListener('click', () => { menuOpen = false; render(); });
    $('g-menu')?.addEventListener('click', (e) => { if (e.target.id === 'g-menu') { menuOpen = false; render(); } });
    root.querySelectorAll('[data-screen]').forEach((b) => b.addEventListener('click', () => { menuOpen = false; go(b.dataset.screen); }));
    root.querySelectorAll('[data-ans]').forEach((b) => b.addEventListener('click', () => {
      const it = items()[qi];
      setAnswer(it.item_no, { value: b.dataset.ans, comment: $('g-comment')?.value ?? '' });
      render();
    }));
    $('g-comment')?.addEventListener('change', (e) => setAnswer(items()[qi].item_no, { comment: e.target.value }));
    $('g-min')?.addEventListener('change', (e) => {
      const it = items()[qi];
      const minutes = e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value)));
      const threshold = it.item_no === 3 ? data.visit.threshold_03 : data.visit.threshold_13;
      const patch = { minutes, comment: $('g-comment')?.value ?? '' };
      if (minutes != null && threshold != null && !answers.get(it.item_no)?.value) patch.value = suggestMinutesAnswer(minutes, threshold);
      setAnswer(it.item_no, patch);
      render();
    });
    root.querySelectorAll('[data-photo]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.files?.[0];
      if (f) addPhoto(inp.dataset.photo === 'receipt' ? null : Number(inp.dataset.photo), f);
    }));
    root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); removePhoto(b.dataset.del); }));
    $('g-name')?.addEventListener('input', (e) => e.target.closest('.g-name').classList.toggle('need', !e.target.value.trim()));
    $('g-name')?.addEventListener('change', (e) => saveName(e.target.value));
    $('g-amount')?.addEventListener('change', (e) => {
      const amount = e.target.value === '' ? null : Number(e.target.value);
      if (amount == null) return;
      if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) { e.target.value = data.visit.receipt_amount ?? ''; return flash(T.badAmount); }
      data.visit.receipt_amount = amount;
      queue.enqueue({ kind: 'receipt', amount });
      saveDraft(); flush();
    });
    root.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => {
      if (screen === 'q' && !menuOpen && !leaveQuestion()) return;
      menuOpen = false;
      go('q', items().findIndex((i) => i.item_no === Number(b.dataset.goto)));
    }));
    $('g-prev')?.addEventListener('click', () => {
      if (screen === 'q') { if (leaveQuestion() && qi > 0) go('q', qi - 1); return; }
      if (screen === 'receipt') return go('q', items().length - 1);
      if (screen === 'summary') return go('receipt');
    });
    $('g-next')?.addEventListener('click', () => {
      if (screen === 'q') {
        if (!leaveQuestion()) return;
        return qi === items().length - 1 ? go('receipt') : go('q', qi + 1);
      }
      if (screen === 'receipt') return go('summary');
    });
    $('g-submit')?.addEventListener('click', (e) => submit(e.currentTarget));
    $('g-install')?.addEventListener('click', () => (demo ? flash(T.installDemo) : install(`${location.pathname}?t=${encodeURIComponent(token)}`)));
    $('g-again')?.addEventListener('click', () => location.reload());
  }

  function firstUnanswered() {
    if (!(data.visit.guest_name || '').trim()) return 0; // el nombre se escribe en la página de la pregunta 1
    const i = items().findIndex((it) => !hasAnswer(it));
    return i === -1 ? 0 : i;
  }

  function msg(text, retry = false) {
    root.className = 'guest screen-msg';
    root.innerHTML = `<img src="shared/logo-turquesa.svg" alt="Кофе Репаблик" class="boot-logo"><p>${esc(text)}</p>${retry ? `<button class="btn btn-main" id="g-retry">${T.retry}</button>` : ''}`;
    document.getElementById('g-retry')?.addEventListener('click', () => load());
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
