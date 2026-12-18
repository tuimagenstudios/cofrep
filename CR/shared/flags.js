// Alertas para el coordinador: dónde mirar con más atención en una visita.
import { distanceMeters } from './geo.js';
import { FLAG_TEXT } from './i18n.ru.js';

const LOW_ACCURACY_M = 200;
const MIN_STAY_MS = 15 * 60 * 1000;

const flag = (code, severity, text_ru) => ({ code, severity, text_ru });
const localDay = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export function computeFlags(visit, location, photos, allPhotoHashesFromOtherVisits) {
  const out = [];

  if (visit.checkin_lat == null || visit.checkin_lng == null) {
    out.push(flag('no_geo', 'warn', FLAG_TEXT.no_geo));
  } else {
    if (visit.checkin_accuracy != null && visit.checkin_accuracy > LOW_ACCURACY_M) {
      out.push(flag('low_accuracy', 'info', FLAG_TEXT.low_accuracy));
    }
    if (location && location.lat != null && location.lng != null) {
      const d = Math.round(distanceMeters(visit.checkin_lat, visit.checkin_lng, location.lat, location.lng));
      if (d > (location.radius_m ?? 300)) out.push(flag('far', 'warn', FLAG_TEXT.far(d)));
    }
  }

  if (visit.checkin_at && visit.window_start && visit.window_end) {
    const t = Date.parse(visit.checkin_at);
    if (t < Date.parse(visit.window_start) || t > Date.parse(visit.window_end)) {
      out.push(flag('outside_window', 'warn', FLAG_TEXT.outside_window));
    }
  }

  if (visit.checkin_at && visit.left_at && Date.parse(visit.left_at) - Date.parse(visit.checkin_at) < MIN_STAY_MS) {
    out.push(flag('short_stay', 'warn', FLAG_TEXT.short_stay));
  }

  const visitDay = visit.checkin_at ? localDay(visit.checkin_at) : null;
  let noExif = false, wrongDate = false, dup = false;
  for (const p of photos) {
    if (!p.exif_taken_at) noExif = true;
    else if (visitDay && localDay(p.exif_taken_at) !== visitDay) wrongDate = true;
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
