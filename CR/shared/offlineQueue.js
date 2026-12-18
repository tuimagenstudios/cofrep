// Cola de operaciones pendientes cuando no hay red.
// Clave = kind + item_no (o step): una operación nueva con la misma clave reemplaza a la anterior.
// Cada operación lleva un id propio: al confirmar un envío se borra SOLO esa operación, así una
// edición hecha mientras viajaba la versión anterior queda en la cola y se envía después.
const KEY = 'tg-queue';

const opKey = (op) => `${op.kind}:${op.item_no ?? ''}:${op.step ?? ''}`;
let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function createQueue(storage, send) {
  const load = () => {
    try { return JSON.parse(storage.getItem(KEY) || '[]'); } catch { return []; }
  };
  const save = (ops) => storage.setItem(KEY, JSON.stringify(ops));

  return {
    enqueue(op) {
      const ops = load().filter((o) => opKey(o) !== opKey(op));
      ops.push({ ...op, _id: newId() });
      save(ops);
    },
    async flush() {
      let sent = 0;
      for (;;) {
        const next = load()[0];
        if (!next) return { sent, failed: 0 };
        const { _id, ...op } = next;
        try {
          await send(op);
        } catch {
          return { sent, failed: 1 };
        }
        sent++;
        save(load().filter((o) => o._id !== _id));
      }
    },
    size() {
      return load().length;
    },
  };
}
