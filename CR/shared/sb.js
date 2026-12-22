// Cliente de Supabase compartido. Usa la misma sesión que la app de equipo (misma storageKey y dominio),
// así la Dirección que ya entró en /Coffeerepublic/ abre el panel sin volver a iniciar sesión.
import { createNet } from './net.js';
import { SUPABASE_URL, SUPABASE_DIRECT_URL, SUPABASE_ANON_KEY, AUTH_STORAGE_KEY } from './config.js?v=2';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_STORAGE_KEY },
  global: { fetch: createNet((...a) => fetch(...a), { bridge: SUPABASE_URL, direct: SUPABASE_DIRECT_URL }) },
});

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const isNetworkError = (err) =>
  !navigator.onLine || /fetch|network|load failed|timeout/i.test(String(err?.message ?? err ?? ''));

const fmt = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const fmtTime = (iso) => (iso ? fmt.format(new Date(iso)) : '—');
export const fmtDate = (iso) => (iso ? fmtDay.format(new Date(iso)) : '—');
export const fmtMoney = (n) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('ru-RU')} ₽`);
// Período del визит solo con fechas: «21.12.2026» o «21.12.2026 – 23.12.2026».
export const periodText = (a, b) => {
  const x = fmtDate(a), y = fmtDate(b);
  return !b || x === y ? x : `${x} – ${y}`;
};
