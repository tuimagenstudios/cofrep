// Nota de la visita según el Excel «Чек-лист тайного гостя · ТЗ для коддинга»:
// cada pregunta tiene un peso («сила пункта»); solo los «Да» suman su peso.
// Nota = Σ peso de los «Да» ÷ Σ de todos los pesos × 100. «Нет» y la tercera opción valen 0,
// salvo cuando la tercera opción significa «todo estaba bien» (na_neutral): esa pregunta sale de la cuenta.
// Debe coincidir con tg_visit_score() en SQL, que es la nota oficial.

const round1 = (n) => Math.round(n * 10) / 10;

export function computeScore(answers, items) {
  const weight = new Map(items.map((i) => [i.item_no, Number(i.weight) || 0]));
  const neutral = new Set(items.filter((i) => i.na_neutral).map((i) => i.item_no));
  const skip = new Set(answers.filter((a) => a.value === 'na' && neutral.has(a.item_no)).map((a) => a.item_no));
  const total = items.reduce((s, i) => s + (skip.has(i.item_no) ? 0 : Number(i.weight) || 0), 0);
  let yes = 0, no = 0, na = 0, got = 0;
  for (const a of answers) {
    if (a.value === 'yes') { yes++; got += weight.get(a.item_no) || 0; }
    else if (a.value === 'no') no++;
    else if (a.value === 'na') na++;
  }
  return { pct: total ? round1((got * 100) / total) : 0, yes, no, na };
}

export function suggestMinutesAnswer(minutes, threshold) {
  return minutes <= threshold ? 'yes' : 'no';
}

// Comentario obligatorio: solo cuando la regla de la pregunta es «obligatorio con Нет».
export const commentRequired = (item, value) => item.comment_rule === 'on_no' && value === 'no';
// Foto obligatoria: igual, solo con «Нет». «optional» se ofrece pero no se exige; «none» ni se muestra.
export const photoRequired = (item, value) => item.photo_rule === 'on_no' && value === 'no';
// Las preguntas de minutos (03 y 13) piden el número de minutos cuando se responde Да o Нет.
export const minutesRequired = (item, value) => item.kind === 'minutes' && (value === 'yes' || value === 'no');

// ¿Se ofrece la tercera opción? En la 12, «Все позиции были в наличии» solo si en la 11 se respondió «Да»
// (si faltó algo, no pueden contradecirse). Misma regla en tg_guest_submit (SQL).
const q12Blocked = (item, answers) => item.item_no === 12 && answers.get(11)?.value !== 'yes';
export const altAllowed = (item, answers) => !!item.alt_label && !q12Blocked(item, answers);

// Qué falta para poder enviar, por pregunta. photoCount(item_no) = fotos ya tomadas de esa pregunta.
export function missingItems(items, answers, photoCount) {
  const out = [];
  for (const it of items) {
    const a = answers.get(it.item_no);
    const need = [];
    if (!a?.value || (a.value === 'na' && q12Blocked(it, answers))) need.push('answer');
    else {
      if (commentRequired(it, a.value) && !(a.comment || '').trim()) need.push('comment');
      if (minutesRequired(it, a.value) && (a.minutes == null || a.minutes === '')) need.push('minutes');
      if (photoRequired(it, a.value) && !photoCount(it.item_no)) need.push('photo');
    }
    if (need.length) out.push({ item_no: it.item_no, need });
  }
  return out;
}
