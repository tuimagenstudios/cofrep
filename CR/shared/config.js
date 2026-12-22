// Proyecto Supabase «coffee-republic» (mismo que la app de equipo).
// La clave publicable está pensada para ir en el navegador; la seguridad la dan RLS y las funciones tg_*.
// El puente de Netlify (carpeta puente/) quedó sin uso: medido el 22-12-2026 sin VPN, se corta a los ~20 KB igual que Supabase.
export const SUPABASE_URL = 'https://kqhbfyhixrnfvsvgekme.supabase.co';
export const SUPABASE_DIRECT_URL = 'https://kqhbfyhixrnfvsvgekme.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_L0FuNHn2SiCXNQ2OCENXEw_jFW-pZ4E';
// Misma storageKey que la app de equipo: si la Dirección ya entró ahí, el panel usa esa sesión.
export const AUTH_STORAGE_KEY = 'coffee-private-session-v1';
export const PHOTO_BUCKET = 'tg-photos';
