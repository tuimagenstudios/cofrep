// Modo demostración (/CR/#demo): la anketa tal como la ve el cliente, con una visita de ejemplo.
// Imita las funciones tg_guest_* en memoria: no escribe nada en Supabase ni sube fotos.
// Solo la abren Андрей, Мария y Tuimagen Studio (main.js comprueba tg_can_view antes).
import { computeScore, commentRequired, minutesRequired } from '../shared/score.js?v=4';

const ok = (data = null) => ({ data, error: null });
const fail = (message) => ({ data: null, error: { message } });

export function createDemoClient(items) {
  const now = Date.now();
  const visit = {
    status: 'created',
    window_start: new Date(now - 30 * 60000).toISOString(),
    window_end: new Date(now + 3 * 3600000).toISOString(),
    order_text: 'Капучино 0,3 л и десерт на выбор',
    receipt_limit: 5000,
    threshold_03: 5,
    threshold_13: 15,
    special_task: 'Попросите бариста посоветовать десерт к кофе.',
    legend: 'Вы впервые в этой кофейне, ждёте подругу.',
    receipt_amount: null, review_comment: null, submitted_at: null, score_pct: null,
  };
  const answers = new Map();
  const photos = new Map(); // photo_id → item_no

  const fns = {
    tg_guest_get_visit: () => ok({
      state: 'open',
      visit: { ...visit },
      location: { name: 'Кофе Репаблик · ДЕМО', address: 'пример адреса' },
      items,
      answers: [...answers.values()],
      photos: [],
    }),
    tg_guest_save_answer: ({ p_item_no, p_value, p_comment, p_minutes }) => {
      const it = items.find((i) => i.item_no === p_item_no);
      if (!it) return fail('invalid_item');
      if (!['yes', 'no', 'na'].includes(p_value) || (p_value === 'na' && !it.alt_label)) return fail('invalid_value');
      if ((p_comment || '').length > 1000) return fail('comment_too_long');
      if (commentRequired(it, p_value) && !(p_comment || '').trim()) return fail('comment_required');
      if (minutesRequired(it, p_value) && p_minutes == null) return fail('minutes_required');
      answers.set(p_item_no, { item_no: p_item_no, value: p_value, comment: p_comment, minutes: p_minutes });
      return ok();
    },
    tg_guest_set_receipt: ({ p_amount }) => { visit.receipt_amount = p_amount; return ok(); },
    tg_guest_photo_slot: ({ p_item_no }) => {
      const photo_id = crypto.randomUUID();
      photos.set(photo_id, p_item_no);
      return ok({ photo_id, path: `demo/${photo_id}.jpg` });
    },
    tg_guest_confirm_photo: () => ok(),
    tg_guest_delete_photo: ({ p_photo_id }) => { photos.delete(p_photo_id); return ok(); },
    tg_guest_submit: () => {
      const { pct } = computeScore([...answers.values()], items);
      visit.status = 'review';
      visit.score_pct = pct;
      return ok({ score_pct: pct });
    },
  };

  return {
    async rpc(name, args = {}) {
      const fn = fns[name];
      return fn ? fn(args) : fail(`demo: ${name}`);
    },
    storage: { from: () => ({ upload: async () => ok() }) },
  };
}
