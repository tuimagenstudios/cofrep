// Proyecto Supabase «coffee-republic» (mismo que la app de equipo).
// La clave publicable está pensada para ir en el navegador; la seguridad la dan RLS y las funciones tg_*.
// La app habla con api.cofrep.com (carpeta puente/), que le pasa los pedidos a Supabase: así abre sin VPN.
// Si el puente no contesta, net.js usa el camino directo.
export const SUPABASE_URL = 'https://api.cofrep.com';
export const SUPABASE_DIRECT_URL = 'https://kqhbfyhixrnfvsvgekme.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_L0FuNHn2SiCXNQ2OCENXEw_jFW-pZ4E';
// Misma storageKey que la app de equipo: si la Dirección ya entró ahí, el panel usa esa sesión.
export const AUTH_STORAGE_KEY = 'coffee-private-session-v1';
export const PHOTO_BUCKET = 'tg-photos';
