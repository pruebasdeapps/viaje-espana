// Fotos de recibos: compresión, subida a Supabase Storage y cola sin conexión.
import { uploadFile, downloadFile, removeFile } from './storage.js';
import { putFile, getFile, deleteFile } from './db.js';
import { h } from './ui.js';

const BUCKET = 'entradas';
const QUEUE_KEY = 'viaje.uploadQueue';

// Reduce la foto a ~1600 px y JPEG para que suba rápido con datos móviles.
export async function compressImage(file, { max = 1600, quality = 0.78 } = {}) {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const hh = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hh;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, hh);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
    return blob && blob.size < file.size ? blob : file;
  } catch (_) {
    return file; // HEIC u otros formatos que el navegador no decodifica: se sube tal cual
  }
}

export function pickImage({ camera = false } = {}) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
    if (camera) input.setAttribute('capture', 'environment');
    document.body.append(input);
    input.addEventListener('change', () => {
      resolve((input.files && input.files[0]) || null);
      setTimeout(() => input.remove(), 1000);
    });
    input.click();
  });
}

function readQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch (_) {
    return [];
  }
}
function writeQueue(q) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch (_) {
    /* noop */
  }
}

// Guarda la foto en el móvil y la sube (o la deja en cola si no hay conexión).
export async function storeReceipt(file, id) {
  const blob = await compressImage(file);
  const path = 'recibos/' + id + '-' + Date.now() + '.jpg';
  await putFile({ path, blob, type: 'imagen', nombre: 'recibo.jpg' });
  try {
    if (!navigator.onLine) throw new Error('offline');
    await uploadFile(BUCKET, path, blob, blob.type || 'image/jpeg');
    return { path, pending: false };
  } catch (_) {
    writeQueue([...readQueue().filter((p) => p !== path), path]);
    return { path, pending: true };
  }
}

// Sube las fotos que quedaron pendientes (se llama al recuperar conexión/sincronizar).
export async function flushUploads() {
  const q = readQueue();
  if (!q.length || !navigator.onLine) return 0;
  const left = [];
  let ok = 0;
  for (const path of q) {
    try {
      const rec = await getFile(path);
      if (!rec) continue;
      await uploadFile(BUCKET, path, rec.blob, rec.blob.type || 'image/jpeg');
      ok++;
    } catch (_) {
      left.push(path);
    }
  }
  writeQueue(left);
  return ok;
}

export function isPending(path) {
  return readQueue().includes(path);
}

export async function receiptBlob(path) {
  const rec = await getFile(path).catch(() => null);
  if (rec && rec.blob) return rec.blob;
  if (!navigator.onLine) throw new Error('Sin conexión: la foto aún no está en este móvil');
  const blob = await downloadFile(BUCKET, path);
  await putFile({ path, blob, type: 'imagen', nombre: 'recibo.jpg' });
  return blob;
}

export async function deleteReceipt(path) {
  writeQueue(readQueue().filter((p) => p !== path));
  await deleteFile(path).catch(() => {});
  await removeFile(BUCKET, path).catch(() => {});
}
