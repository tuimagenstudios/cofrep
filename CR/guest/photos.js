// Prepara una foto en el teléfono: fecha EXIF y huella (sha256) del original, y copia comprimida para subir.
import { readExifDate } from '../shared/exif.js';

const MAX_SIDE = 1600;
const QUALITY = 0.8;

export async function preparePhoto(file) {
  const buf = await file.arrayBuffer();
  const exif_taken_at = readExifDate(buf);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const bmp = await loadImage(file);
  const blob = await toBlob(draw(bmp, MAX_SIDE), QUALITY);
  const thumb = draw(bmp, 220).toDataURL('image/jpeg', 0.7);
  if (bmp.close) bmp.close();
  return { blob, sha256, exif_taken_at, thumb };
}

async function loadImage(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function draw(img, max) {
  const w = img.width, h = img.height;
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

const toBlob = (canvas, q) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('compress'))), 'image/jpeg', q));
