// Nota de la visita: ДА ÷ (ДА + НЕТ) × 100, «Не было» (na) no cuenta.
// Debe coincidir con visit_score() en SQL, que es la nota oficial.

export function computeScore(answers) {
  let yes = 0, no = 0, na = 0;
  for (const a of answers) {
    if (a.value === 'yes') yes++;
    else if (a.value === 'no') no++;
    else if (a.value === 'na') na++;
  }
  const pct = yes + no === 0 ? null : Math.round((yes * 1000) / (yes + no)) / 10;
  return { pct, yes, no, na };
}

export function blockScores(answers, items) {
  const blockOf = new Map(items.map((i) => [i.item_no, i.block_no]));
  const blocks = new Map();
  for (const i of items) if (!blocks.has(i.block_no)) blocks.set(i.block_no, { block_no: i.block_no, yes: 0, total: 0 });
  for (const a of answers) {
    const b = blocks.get(blockOf.get(a.item_no));
    if (!b || a.value === 'na') continue;
    b.total++;
    if (a.value === 'yes') b.yes++;
  }
  return [...blocks.values()].sort((x, y) => x.block_no - y.block_no);
}

export function suggestMinutesAnswer(minutes, threshold) {
  return minutes <= threshold ? 'yes' : 'no';
}
