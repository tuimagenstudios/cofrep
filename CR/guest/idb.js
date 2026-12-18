// Fotos pendientes de subir (sin red): se guardan en IndexedDB «tg-photos» hasta que vuelva la conexión.
const DB = 'tg-photos';
const STORE = 'pending';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(out?.result ?? out); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export const putPending = (photo) => tx('readwrite', (s) => s.put(photo));
export const removePending = (id) => tx('readwrite', (s) => s.delete(id));
export async function listPending(token) {
  const all = await tx('readonly', (s) => s.getAll());
  return (all || []).filter((p) => p.token === token);
}
