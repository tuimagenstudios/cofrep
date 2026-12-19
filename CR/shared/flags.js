// Alertas para el coordinador: dónde mirar con más atención en una visita.
// Sin GPS ni cronómetro (se quitaron a pedido del cliente): se revisan las fotos, el período y el ticket.
import { FLAG_TEXT } from './i18n.ru.js?v=4';

const DAY_MS = 24 * 60 * 60 * 1000;
const flag = (code, severity, text_ru) => ({ code, severity, text_ru });
const dayStart = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function computeFlags(visit, photos, allPhotoHashesFromOtherVisits) {
  const out = [];
  const start = Date.parse(visit.window_start);
  const end = Date.parse(visit.window_end);
  const hasWindow = Number.isFinite(start) && Number.isFinite(end);

  // Mismo margen que el servidor (tg_is_late): hasta 24 h después del cierre del período.
  if (hasWindow && visit.submitted_at) {
    const t = Date.parse(visit.submitted_at);
    if (t < start || t > end + DAY_MS) out.push(flag('outside_window', 'warn', FLAG_TEXT.outside_window));
  }

  // Una foto vale si se tomó entre el día de inicio del período y el día siguiente a su cierre.
  const from = hasWindow ? dayStart(start) : null;
  const to = hasWindow ? dayStart(end + DAY_MS) + DAY_MS : null;
  let noExif = false, wrongDate = false, dup = false;
  for (const p of photos) {
    if (!p.exif_taken_at) noExif = true;
    else if (hasWindow) {
      const t = Date.parse(p.exif_taken_at);
      if (t < from || t >= to) wrongDate = true;
    }
    if (p.sha256 && allPhotoHashesFromOtherVisits.has(p.sha256)) dup = true;
  }
  if (noExif) out.push(flag('no_exif', 'info', FLAG_TEXT.no_exif));
  if (wrongDate) out.push(flag('photo_date', 'warn', FLAG_TEXT.photo_date));
  if (dup) out.push(flag('dup_photo', 'warn', FLAG_TEXT.dup_photo));

  if (visit.receipt_amount != null && visit.receipt_limit != null && Number(visit.receipt_amount) > Number(visit.receipt_limit)) {
    out.push(flag('over_limit', 'warn', FLAG_TEXT.over_limit));
  }

  return out;
}
