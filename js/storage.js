import { CONFIG, SYNC_ENABLED } from './config.js';
import { authToken, ensureFreshSession } from './sync.js';
import { deviceToken } from './device.js';

function base() {
  return CONFIG.supabaseUrl.replace(/\/$/, '');
}

function headers(extra = {}) {
  return {
    apikey: CONFIG.supabaseAnonKey,
    Authorization: `Bearer ${authToken() || CONFIG.supabaseAnonKey}`,
    'x-device-token': deviceToken(),
    ...extra,
  };
}

// Mismo límite que el bucket «entradas» en Supabase (25 MB).
export const MAX_ARCHIVO = 25 * 1024 * 1024;

export async function uploadFile(bucket, path, file, contentType) {
  if (!SYNC_ENABLED) throw new Error('Sincronización no configurada');
  if (file && file.size > MAX_ARCHIVO) throw new Error('El archivo pesa más de 25 MB');
  await ensureFreshSession();
  const res = await fetch(`${base()}/storage/v1/object/${bucket}/${path}`, {
    method: 'POST',
    headers: {
      ...headers(),
      'Content-Type': contentType || file.type || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: file,
  });
  if (!res.ok) throw new Error('No se pudo subir el archivo (HTTP ' + res.status + ')');
  return path;
}

export async function signedUrl(bucket, path, expiresIn = 300) {
  await ensureFreshSession();
  const res = await fetch(`${base()}/storage/v1/object/sign/${bucket}/${path}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn }),
  });
  if (!res.ok) throw new Error('No se pudo firmar el archivo (HTTP ' + res.status + ')');
  const data = await res.json();
  const rel = data.signedURL || data.signedUrl || null;
  if (!rel) return null;
  return /^https?:/.test(rel) ? rel : base() + '/storage/v1' + (rel.startsWith('/') ? rel : '/' + rel);
}

export async function downloadFile(bucket, path) {
  await ensureFreshSession();
  const res = await fetch(`${base()}/storage/v1/object/authenticated/${bucket}/${path}?u=${crypto.randomUUID()}`, {
    // «u» hace única cada descarga: la CDN no puede servir una copia sin volver a comprobar el permiso.
    headers: headers(),
    cache: 'no-store',
  });
  if (!res.ok) {
    // 400/404: el archivo no llegó a subirse al servidor (o se borró).
    if (res.status === 400 || res.status === 404) {
      const e = new Error('Este archivo no está en la nube: se adjuntó en otro móvil y no llegó a subirse. Vuelve a adjuntarlo desde Reservas.');
      e.noSubido = true;
      throw e;
    }
    throw new Error('No se pudo descargar el archivo. Comprueba la conexión y vuelve a intentarlo.');
  }
  return res.blob();
}

export async function removeFile(bucket, path) {
  await ensureFreshSession();
  const res = await fetch(`${base()}/storage/v1/object/${bucket}/${path}`, {
    method: 'DELETE',
    headers: headers(),
  });
  if (!res.ok && res.status !== 404) throw new Error('No se pudo borrar el archivo (HTTP ' + res.status + ')');
  return true;
}
