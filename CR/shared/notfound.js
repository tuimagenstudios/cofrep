// Página 404 genérica: para quien no tiene un enlace válido ni permiso, CR «no existe».
// Sin logo, sin marca y sin texto que revele qué hay en esta dirección.
export function showNotFound(root) {
  document.title = '404 Not Found';
  document.querySelector('link[rel="manifest"]')?.remove();
  document.getElementById('cr-install')?.remove();
  document.body.className = '';
  document.body.removeAttribute('style');
  document.documentElement.style.background = '#fff';
  root.className = '';
  root.innerHTML = `<div style="font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;min-height:100vh;padding:32px">
    <h1 style="font-size:32px;font-weight:bold;margin:0 0 16px">Not Found</h1>
    <p style="font-size:16px;margin:0 0 24px">The requested URL was not found on this server.</p>
    <hr style="border:0;border-top:1px solid #ccc">
  </div>`;
}
