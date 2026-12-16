// Fotos de recibos: compresión, subida a Supabase Storage y cola sin conexión.
import { uploadFile, downloadFile, removeFile } from './storage.js';
import { putFile, getFile, deleteFile } from './db.js';
import { h, toast } from './ui.js';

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

// Elegir de la galería: el input va en el DOM (visible para el sistema) y se abre con el gesto del usuario.
function pickFromGallery() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', 'aria-hidden': 'true', tabindex: '-1', style: { position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px', opacity: '0' } });
    document.body.append(input);
    let done = false;
    const finish = (f) => {
      if (done) return;
      done = true;
      resolve(f);
      setTimeout(() => input.remove(), 1500);
    };
    input.addEventListener('change', () => finish((input.files && input.files[0]) || null));
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

// Cámara dentro de la app (getUserMedia). Si no hay permiso o no existe, se usa la cámara del sistema.
function pickFromCamera() {
  return new Promise(async (resolve) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return resolve(await systemCamera());
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    } catch (e) {
      const why = e && e.name === 'NotAllowedError' ? 'Permiso de cámara denegado: actívalo en los ajustes del navegador para esta app.' : 'No se pudo abrir la cámara (' + ((e && e.name) || 'error') + ').';
      toast(why, 'error');
      return resolve(await systemCamera());
    }
    const video = h('video', { autoplay: '', playsinline: '', muted: '' });
    video.muted = true;
    video.srcObject = stream;
    video.play && video.play().catch(() => {});
    const stop = () => stream.getTracks().forEach((t) => t.stop());
    const close = (f) => {
      stop();
      wrap.remove();
      resolve(f);
    };
    const shoot = () => {
      if (!video.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      c.toBlob((blob) => close(blob ? new File([blob], 'recibo.jpg', { type: 'image/jpeg' }) : null), 'image/jpeg', 0.9);
    };
    const wrap = h(
      'div',
      { class: 'cam' },
      video,
      h('div', { class: 'cam__bar' }, h('button', { class: 'cam__cancel', type: 'button', onClick: () => close(null) }, 'Cancelar'), h('button', { class: 'cam__shoot', type: 'button', 'aria-label': 'Hacer foto', onClick: shoot }), h('span', { class: 'cam__sp' }))
    );
    document.body.append(wrap);
    setTimeout(() => {
      if (wrap.isConnected && !video.videoWidth) toast('La cámara no responde. Pulsa Cancelar y prueba «Elegir de la galería».', 'error');
    }, 4000);
  });
}

function systemCamera() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', 'aria-hidden': 'true', tabindex: '-1', style: { position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px', opacity: '0' } });
    document.body.append(input);
    input.addEventListener('change', () => {
      resolve((input.files && input.files[0]) || null);
      setTimeout(() => input.remove(), 1500);
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

export function pickImage({ camera = false } = {}) {
  return camera ? pickFromCamera() : pickFromGallery();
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
