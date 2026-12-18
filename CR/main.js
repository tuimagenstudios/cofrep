// Entrada única de CR:  /CR/?t=<token>  → anketa del cliente misterioso
//                       /CR/#panel      → panel de la Dirección (solo Андрей, Мария, Tuimagen Studio)
// Cualquier otra cosa (o sin permiso) → 404 genérico: la página no debe delatar que existe.
import { showNotFound } from './shared/notfound.js';

const token = new URLSearchParams(location.search).get('t');
const wantsPanel = location.hash.startsWith('#panel');
const root = document.getElementById('app');

try {
  if (token) {
    const { startGuest } = await import('./guest/guest.js?v=2');
    await startGuest(root, token);
  } else if (wantsPanel) {
    const { startPanel } = await import('./panel/panel.js?v=2');
    await startPanel(root);
  } else {
    showNotFound(root);
  }
} catch (err) {
  console.error(err);
  showNotFound(root);
}
