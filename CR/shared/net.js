// Pedidos a Supabase con límite de espera y dos caminos.
//  - Directo: el normal.
//  - Google: un script puente (integraciones/puente-apps-script.gs) para las redes que cortan a Supabase cerca de los 20 KB.
// Al abrir se manda un pedido de prueba de unos 150 KB: si pasa completo se usa el directo; si no, el puente. Así la app abre sin VPN.
//  - Lecturas: se cortan y se reintentan solas, por el camino que corresponda en ese momento.
//  - Escrituras: se cortan, pero no se repiten acá (podrían haberse guardado).
//  - La respuesta se baja completa dentro del límite: también cubre las que se cortan por la mitad.
const READ_RPC = /\/rpc\/(tg_can_view|tg_guest_get_visit|tg_admin_cleanup_candidates|coffee_leaderboard|coffee_storage_usage)$/;

export function createNet(rawFetch, { read = [15000, 25000], write = 45000, storage = 120000, pause = 800, relay = '', target = '', key = '', store = null, probe = 6000, patience = 1500, fresh = 300000, gather = 15 } = {}) {
  let mode = null, probing = null, checked = 0, lot = [];
  const canRelay = !!relay && !!target;

  async function limited(ms, outer, work) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop);
    let late = false;
    const timer = ms ? setTimeout(() => { late = true; stop(); }, ms) : 0;
    try { return await work(ctl.signal); } catch (err) {
      if (late) throw new TypeError('Failed to fetch (timeout)');
      throw err;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', stop);
    }
  }

  const make = (body, r) => new Response(body && (body.byteLength || body.length) ? body : null, r);

  const direct = (input, init, ms) => limited(ms, init.signal, async (signal) => {
    const r = await rawFetch(input, ms ? { ...init, signal } : init);
    return make(await r.arrayBuffer(), { status: r.status, statusText: r.statusText, headers: r.headers });
  });

  // ¿Esta red deja pasar algo grande? PostgREST devuelve en el error el nombre que se le mandó: ida 48 KB, vuelta 96 KB. No toca datos.
  // Tiene que ser bastante más que los ~20 KB del corte: con 16 KB a veces pasaba y la app se trababa después.
  function check() {
    if (!canRelay) return Promise.resolve('direct');
    probing ??= limited(probe, null, async (signal) => {
      const r = await rawFetch(`${target}/rest/v1/rpc/tg_net_probe`, { method: 'POST', signal, headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ ['p' + 'x'.repeat(48000)]: 1 }) });
      await r.arrayBuffer();
      return 'direct';
    }).catch(() => 'relay').then((m) => {
      mode = m; probing = null; checked = Date.now();
      try { store?.setItem('net-mode', m); } catch { /* sin almacenamiento: se prueba cada vez */ }
      return m;
    });
    return probing;
  }
  // Camino para un pedido. Se arranca con lo último que funcionó y se comprueba de fondo; la red puede cambiar (VPN, wifi).
  async function choose(isRead, isFile) {
    if (!canRelay) return 'direct';
    if (!mode) { try { const m = store?.getItem('net-mode'); if (m === 'direct' || m === 'relay') mode = m; } catch { /* se prueba igual */ } }
    const age = Date.now() - checked;
    if (age > fresh || (isFile && !isRead && age > 60000)) check();
    if (mode === 'relay') return mode;
    // Lo que guarda datos no se puede repetir: espera a saber si la red sirve.
    if (!isRead) return probing ?? mode;
    if (mode) return mode;
    // Primera vez: si la prueba no contestó enseguida, leer por Google es más lento pero seguro.
    return Promise.race([probing, new Promise((ok) => setTimeout(() => ok('relay'), patience))]);
  }
  // Una lectura directa se abandona apenas se sabe que esta red corta.
  function directRead(input, init, ms) {
    if (!probing) return direct(input, init, ms);
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    init.signal?.addEventListener('abort', stop);
    const moved = probing.then((m) => (m === 'relay' ? (stop(), viaRelay(input, init, ms)) : new Promise(() => {})));
    const straight = direct(input, { ...init, signal: ctl.signal }, ms);
    return Promise.race([moved, straight.catch((err) => { if (ctl.signal.aborted && !init.signal?.aborted) return moved; throw err; })]);
  }

  async function pack(input, init) {
    const q = new Request(input, init);
    const u = new URL(q.url);
    const h = {};
    q.headers.forEach((v, k) => { h[k] = v; });
    let m = q.method;
    if (m === 'HEAD') { m = 'GET'; h.range = '0-0'; } // Apps Script no tiene HEAD: se pide una sola fila
    const out = { m, p: u.pathname + u.search, h };
    if (m !== 'GET') {
      const bytes = new Uint8Array(await q.arrayBuffer());
      if (bytes.length) {
        if (/json|text|urlencoded/.test(h['content-type'] || '')) out.b = new TextDecoder().decode(bytes);
        else { out.x = 1; out.b = toB64(bytes); }
      }
    }
    return out;
  }

  // Los pedidos que salen juntos viajan en un solo envío: cada ida y vuelta por Google tarda más de un segundo.
  function send(q) {
    return new Promise((ok, no) => {
      lot.push({ q, ok, no });
      if (lot.length === 1) setTimeout(flush, gather);
    });
  }
  async function flush() {
    const all = lot; lot = [];
    for (let i = 0; i < all.length; i += 12) {
      const part = all.slice(i, i + 12);
      (async () => {
        try {
          // text/plain a propósito: así el navegador no pregunta antes (Apps Script no contesta OPTIONS).
          const r = await rawFetch(relay, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ r: part.map((x) => x.q) }), credentials: 'omit' });
          const d = await r.json().catch(() => ({}));
          if (!Array.isArray(d.r) || d.r.length !== part.length) throw new TypeError(`Failed to fetch (relay ${d.error || r.status})`);
          part.forEach((x, n) => x.ok(d.r[n]));
        } catch (err) { part.forEach((x) => x.no(err)); }
      })();
    }
  }
  const aborted = (signal) => new Promise((_, no) => {
    const stop = () => no(new DOMException('aborted', 'AbortError'));
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop);
  });
  const viaRelay = (input, init, ms) => limited(ms, init.signal, async (signal) => {
    const q = await pack(input, init);
    const a = await Promise.race([send(q), aborted(signal)]);
    return make(a.x ? fromB64(a.b) : a.b, { status: a.s, headers: a.h });
  });

  async function net(input, init = {}) {
    const url = String(input?.url ?? input);
    const method = (init.method || input?.method || 'GET').toUpperCase();
    const isFile = url.includes('/storage/v1/');
    const isRead = method === 'GET' || method === 'HEAD' || READ_RPC.test(url.split('?')[0]);
    const go = async (ms) => {
      const way = await choose(isRead, isFile);
      return way === 'relay' ? viaRelay(input, init, ms) : isRead ? directRead(input, init, ms) : direct(input, init, ms);
    };
    if (!isRead) {
      try { return await go(isFile ? storage : write); } catch (err) { checked = 0; throw err; } // que el próximo pedido vuelva a probar la red
    }
    const waits = isFile ? [storage] : read;
    for (let i = 0; ; i++) {
      try { return await go(waits[i]); } catch (err) {
        if (init.signal?.aborted || i === waits.length - 1) throw err;
        await Promise.all([new Promise((r) => setTimeout(r, pause)), check()]); // la red pudo cambiar (VPN, wifi)
      }
    }
  }
  globalThis.addEventListener?.('online', () => { checked = 0; });
  net.isRelay = () => mode === 'relay';
  net.check = check;
  return net;
}

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
function fromB64(b) {
  const s = atob(b || ''), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
