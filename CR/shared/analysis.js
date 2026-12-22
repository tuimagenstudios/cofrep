// Análisis de la opinión de los clientes misteriosos para la Dirección:
// nota sobre 10, % por cada una de las 31 preguntas y qué mejorar.
// Como en el Excel, solo «Да» cuenta a favor: el % de una pregunta es ДА ÷ todas sus respuestas.
// Si la tercera opción significa «todo estaba bien» (na_neutral), esas respuestas no entran en el %.

const round1 = (n) => Math.round(n * 10) / 10;
const pctOf = (yes, total) => (total === 0 ? null : round1((yes * 100) / total));

export function toTen(pct) {
  return pct == null ? null : round1(pct / 10);
}

export function analyze(items, visits, answers) {
  const visitIds = new Set(visits.map((v) => v.id));
  const order = new Map(visits.map((v) => [v.id, Date.parse(v.submitted_at || 0) || 0]));
  const byItem = new Map(items.map((i) => [i.item_no, { ...i, yes: 0, no: 0, na: 0, comments: [] }]));

  const sorted = answers
    .filter((a) => visitIds.has(a.visit_id))
    .sort((a, b) => (order.get(b.visit_id) || 0) - (order.get(a.visit_id) || 0)); // comentarios más recientes primero
  for (const a of sorted) {
    const it = byItem.get(a.item_no);
    if (!it || !['yes', 'no', 'na'].includes(a.value)) continue;
    it[a.value]++;
    if (a.value !== 'yes' && !(a.value === 'na' && it.na_neutral) && a.comment && a.comment.trim()) it.comments.push(a.comment.trim());
  }

  const perItem = [...byItem.values()].map((it) => {
    const counted = it.yes + it.no + (it.na_neutral ? 0 : it.na);
    return { ...it, counted, pct: pctOf(it.yes, counted) };
  });


  const scored = visits.map((v) => v.score_pct).filter((p) => p != null).map(Number);
  const avgPct = scored.length ? round1(scored.reduce((s, p) => s + p, 0) / scored.length) : null;

  const withData = perItem.filter((i) => i.pct != null);
  const improve = withData.filter((i) => i.pct < 100).sort((a, b) => a.pct - b.pct || a.item_no - b.item_no);
  const strengths = withData.filter((i) => i.pct === 100);

  return { visits: visits.length, avgPct, avgTen: toTen(avgPct), perItem, improve, strengths };
}
