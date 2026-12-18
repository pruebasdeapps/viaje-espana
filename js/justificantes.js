// Justificantes de pago (PDF o foto) de un gasto: se guardan en el almacén privado y en este móvil.
import { h, toast } from './ui.js';
import { uploadFile, downloadFile, removeFile } from './storage.js';
import { putFile, getFile, deleteFile } from './db.js';
import { openFile } from './docviewer.js';
import { SYNC_ENABLED } from './config.js';
import { currentUser } from './sync.js';

export const puedeSubir = () => SYNC_ENABLED && !!currentUser();

export function tipoDe(name) {
  const ext = (String(name).split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic'].includes(ext)) return 'imagen';
  return 'otro';
}

export function elegirJustificante() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: '.pdf,image/*', 'aria-hidden': 'true', tabindex: '-1', style: { position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px', opacity: '0' } });
    document.body.append(input);
    let done = false;
    const fin = (f) => {
      if (done) return;
      done = true;
      resolve(f);
      setTimeout(() => input.remove(), 1500);
    };
    input.addEventListener('change', () => fin((input.files && input.files[0]) || null));
    input.addEventListener('cancel', () => fin(null));
    input.click();
  });
}

// Sube el archivo y devuelve los campos que se guardan en el gasto
export async function subirJustificante(file, gastoId) {
  if (!puedeSubir()) throw new Error('Inicia sesión para subir el justificante');
  if (!navigator.onLine) throw new Error('Sin conexión: súbelo cuando tengas internet');
  const tipo = tipoDe(file.name);
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = 'just-' + (gastoId || 'gasto') + '-' + Date.now() + '-' + safe;
  await uploadFile('entradas', path, file, file.type || undefined);
  await putFile({ path, blob: file, type: tipo, nombre: file.name }).catch(() => {});
  return { justificante: path, justificante_nombre: file.name, justificante_tipo: tipo };
}

export async function quitarArchivoJustificante(path) {
  if (!path) return;
  await removeFile('entradas', path).catch(() => {});
  await deleteFile(path).catch(() => {});
}

export async function abrirJustificante(g) {
  try {
    toast('Abriendo…');
    let blob = ((await getFile(g.justificante).catch(() => null)) || {}).blob;
    if (!blob) {
      if (!navigator.onLine) throw new Error('Sin conexión y este justificante aún no está guardado en el móvil');
      blob = await downloadFile('entradas', g.justificante);
      await putFile({ path: g.justificante, blob, type: g.justificante_tipo, nombre: g.justificante_nombre }).catch(() => {});
    }
    await openFile(blob, { tipo: g.justificante_tipo, nombre: g.justificante_nombre || 'Justificante · ' + (g.descripcion || '') });
  } catch (e) {
    toast(e.message || 'No se pudo abrir', 'error');
  }
}
