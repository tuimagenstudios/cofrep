// Cliente de Supabase compartido. Usa la misma sesión que la app de equipo (misma storageKey y dominio),
// así la Dirección que ya entró en /Coffeerepublic/ abre el panel sin volver a iniciar sesión.
import { createNet } from './net.js?v=2';
import { SUPABASE_URL, RELAY_URL, SUPABASE_ANON_KEY, AUTH_STORAGE_KEY } from './config.js?v=4';

let store = null;
try { store = window.localStorage; } catch { /* sin almacenamiento */ }
export const net = createNet((...a) => fetch(...a), { relay: RELAY_URL, target: SUPABASE_URL, key: SUPABASE_ANON_KEY, store });

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_STORAGE_KEY },
  global: { fetch: net },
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
