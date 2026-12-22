// Pedidos a Supabase con límite de espera. Sin esto, una conexión que se traba (señal débil, red filtrada)
// deja la pantalla esperando para siempre y sin aviso.
//  - Lecturas: se cortan y se reintentan solas.
//  - Escrituras: se cortan, pero no se repiten acá (podrían haberse guardado).
//  - La respuesta se baja completa dentro del límite: también cubre las que se cortan por la mitad.
const READ_RPC = /\/rpc\/(tg_can_view|tg_guest_get_visit|tg_admin_cleanup_candidates)$/;

export function createNet(rawFetch, { read = [15000, 25000], write = 45000, storage = 120000, pause = 800, bridge = '', direct = '' } = {}) {
  let skipBridge = false; // el puente no contestó y el camino directo sí: seguir directo hasta recargar
  const directUrl = (url) => direct + url.slice(bridge.length);
  async function once(input, init, ms) {
    if (!ms) return rawFetch(input, init);
    const ctl = new AbortController();
    const outer = init.signal;
    const stop = () => ctl.abort();
    if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop);
    let late = false;
    const timer = setTimeout(() => { late = true; stop(); }, ms);
    try {
      const r = await rawFetch(input, { ...init, signal: ctl.signal });
      const body = await r.arrayBuffer();
      return new Response(body.byteLength ? body : null, { status: r.status, statusText: r.statusText, headers: r.headers });
    } catch (err) {
      if (late) throw new TypeError('Failed to fetch (timeout)');
      throw err;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', stop);
    }
  }

  return async function net(input, init = {}) {
    const url = String(input?.url ?? input);
    const canSwitch = !!bridge && !!direct && typeof input !== 'object' && url.startsWith(bridge);
    if (canSwitch && skipBridge) input = directUrl(url);
    const method = (init.method || input?.method || 'GET').toUpperCase();
    if (url.includes('/storage/v1/')) return once(input, init, storage);
    const isRead = method === 'GET' || method === 'HEAD' || READ_RPC.test(url.split('?')[0]);
    if (!isRead) return once(input, init, write);
    for (let i = 0; ; i++) {
      try { return await once(input, init, read[i]); } catch (err) {
        if (init.signal?.aborted) throw err;
        if (i === read.length - 1) {
          if (!canSwitch || skipBridge) throw err;
          const r = await once(directUrl(url), init, read[0]);
          skipBridge = true;
          return r;
        }
        await new Promise((r) => setTimeout(r, pause));
      }
    }
  };
}
