// Entrada única de CR:  /CR/?t=<token>  → anketa del cliente misterioso
//                       /CR/?app=visit → el ícono instalado: la última visita abierta en este aparato
//                       /CR/#panel      → panel de la Dirección (solo Андрей, Мария, Tuimagen Studio)
//                       /CR/?app=panel → el panel instalado: sin sesión pide correo y código
//                       /CR/#demo       → la anketa con una visita de ejemplo, sin guardar nada (mismo acceso que el panel)
// Cualquier otra cosa (o sin permiso) → 404 genérico: la página no debe delatar que existe.
import { showNotFound } from './shared/notfound.js';
import { visitToken } from './shared/install.js?v=2';

const token = visitToken(location.search, { getItem: (k) => localStorage.getItem(k) });
const wantsPanel = location.hash.startsWith('#panel') || new URLSearchParams(location.search).get('app') === 'panel';
const wantsDemo = location.hash.startsWith('#demo');
const root = document.getElementById('app');

try {
  if (token) {
    const { startGuest } = await import('./guest/guest.js?v=17');
    await startGuest(root, token);
  } else if (wantsPanel) {
    const { startPanel } = await import('./panel/panel.js?v=18');
    await startPanel(root);
  } else if (wantsDemo) {
    await startDemo();
  } else {
    showNotFound(root);
  }
} catch (err) {
  console.error(err);
  showNotFound(root);
}

async function startDemo() {
  const { sb } = await import('./shared/sb.js?v=11');
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showNotFound(root);
  const { data: ok, error } = await sb.rpc('tg_can_view');
  if (error || ok !== true) return showNotFound(root);
  const items = await sb.from('tg_checklist_items').select('item_no, text, kind, weight, alt_label, comment_rule, photo_rule, na_neutral').order('item_no');
  if (items.error) throw items.error;
  const [{ startGuest }, { createDemoClient }] = await Promise.all([import('./guest/guest.js?v=17'), import('./guest/demo.js?v=12')]);
  await startGuest(root, 'demo', { client: createDemoClient(items.data), demo: true });
}
