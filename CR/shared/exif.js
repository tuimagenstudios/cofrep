// Lee la fecha de captura de una foto JPEG (EXIF DateTimeOriginal, o DateTime de IFD0).
// Devuelve ISO (UTC) interpretando la fecha EXIF como hora local del teléfono, o null.
// Sin dependencias; nunca lanza: una foto rara solo queda «sin fecha».

export function readExifDate(arrayBuffer) {
  try {
    const v = new DataView(arrayBuffer);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 <= v.byteLength) {
      if (v.getUint8(off) !== 0xff) return null;
      const marker = v.getUint8(off + 1);
      if (marker === 0xda || marker === 0xd9) return null; // empieza la imagen: no hubo EXIF
      const size = v.getUint16(off + 2);
      if (marker === 0xe1 && size >= 8 && v.getUint32(off + 4) === 0x45786966 /* "Exif" */) {
        return parseTiff(v, off + 10, Math.min(v.byteLength, off + 2 + size));
      }
      off += 2 + size;
    }
  } catch { /* archivo inválido */ }
  return null;
}

function parseTiff(v, start, end) {
  const order = v.getUint16(start);
  const le = order === 0x4949;
  if (!le && order !== 0x4d4d) return null;
  const u16 = (o) => v.getUint16(start + o, le);
  const u32 = (o) => v.getUint32(start + o, le);
  const inRange = (o, n) => start + o >= start && start + o + n <= end;

  const readIfd = (ifdOff) => {
    const tags = new Map();
    if (!inRange(ifdOff, 2)) return tags;
    const n = u16(ifdOff);
    for (let i = 0; i < n; i++) {
      const e = ifdOff + 2 + i * 12;
      if (!inRange(e, 12)) break;
      tags.set(u16(e), { type: u16(e + 2), count: u32(e + 4), valueOff: e + 8 });
    }
    return tags;
  };
  const ascii = (tag) => {
    if (!tag || tag.type !== 2) return null;
    const o = tag.count > 4 ? u32(tag.valueOff) : tag.valueOff;
    if (!inRange(o, tag.count)) return null;
    let s = '';
    for (let i = 0; i < tag.count; i++) {
      const c = v.getUint8(start + o + i);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s;
  };

  const ifd0 = readIfd(u32(4));
  let text = null;
  const exifPtr = ifd0.get(0x8769);
  if (exifPtr) text = ascii(readIfd(u32(exifPtr.valueOff)).get(0x9003));
  if (!text) text = ascii(ifd0.get(0x0132));
  return toIso(text);
}

function toIso(text) {
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(text || '');
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (y < 1990 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
