// Lógica pura de sincronización de la anketa (probada con node --test).

// Repite flush() hasta que no quede nada pendiente. Devuelve false si no se pudo vaciar
// (sin red): en ese caso NO se debe enviar la anketa, porque faltarían datos.
export async function drain(flush, remaining, maxRounds = 5) {
  for (let i = 0; i < maxRounds; i++) {
    await flush();
    if (remaining() === 0) return true;
  }
  return remaining() === 0;
}

// Qué hacer si falla subir o confirmar una foto:
//  'network' → reintentar más tarde (no tocar la foto)
//  'slot'    → la ranura venció o el archivo no llegó: pedir una ranura nueva y reintentar
//  'fatal'   → no se puede (límite de fotos, visita cerrada…): avisar y descartar
export function classifyUploadError(err, online) {
  const msg = String(err?.message ?? err ?? '');
  if (!online || /fetch|network|load failed|timeout/i.test(msg)) return 'network';
  if (/row-level security|unauthorized|not_uploaded/i.test(msg) || String(err?.statusCode) === '403') return 'slot';
  return 'fatal';
}
