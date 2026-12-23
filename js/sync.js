import { CONFIG, SYNC_ENABLED } from './config.js';
import { applyRemote, allLocal, get as getItem, setSyncHook, dedupeLocal, resetAll } from './store.js';
import { wipeFiles } from './db.js';
import { get as getSetting } from './settings.js';
import { toast } from './ui.js';
import { deviceToken } from './device.js';

const TABLE = 'trip_items';
const listeners = new Set();
let status = { state: SYNC_ENABLED ? 'idle' : 'disabled', last: null, message: '' };
let subiendo = null; // subida en curso
let pushTimer = null;
let reintentar = 0; // tras un fallo, hora a partir de la cual se vuelve a probar

// Lo que ha cambiado en este móvil y aún no está en la nube. Se guarda para que no se pierda al cerrar la app.
const KEY_PEND = 'viaje.pendientes';
const KEY_DUENO = 'viaje.dueno'; // de quién son los datos guardados en este móvil
function pendientes() {
  try {
    const raw = localStorage.getItem(KEY_PEND);
    if (raw) return new Set(JSON.parse(raw));
  } catch (_) {
    /* noop */
  }
  return null;
}
function guardarPendientes(set) {
  try { localStorage.setItem(KEY_PEND, JSON.stringify([...set])); } catch (_) {}
}
function hayPendientes() {
  const p = pendientes();
  return !!p && p.size > 0;
}

function baseUrl() {
  return CONFIG.supabaseUrl.replace(/\/$/, '');
}

function headers(extra = {}) {
  const token = authToken();
  return {
    apikey: CONFIG.supabaseAnonKey,
    Authorization: `Bearer ${token || CONFIG.supabaseAnonKey}`,
    'Content-Type': 'application/json',
    'x-device-token': deviceToken(),
    ...extra,
  };
}

function readSession() {
  try {
    const raw = localStorage.getItem('viaje.session');
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function authToken() {
  const session = readSession();
  if (!session || !session.access_token) return null;
  if (porCaducar(session)) ensureFreshSession().catch(() => {});
  return session.access_token;
}

// Margen para renovar: 60 s, o la mitad de la vida del token si es más corta.
function porCaducar(session) {
  if (!session.expires_at) return false;
  const vida = session.expires_in ? session.expires_in * 1000 : 3600000;
  const margen = Math.min(60000, vida / 2);
  return Date.now() > session.expires_at - margen;
}

// Tras un intento de renovación (bien o mal), espera antes de volver a intentarlo.
// Se guarda en localStorage para que valga también entre pestañas.
const PAUSA_OK = 20000;
const PAUSA_ERROR = 60000;
function enPausa() {
  const hasta = Number(localStorage.getItem('viaje.refreshPausa') || 0);
  return Date.now() < hasta;
}
function pausar(ms) {
  try { localStorage.setItem('viaje.refreshPausa', String(Date.now() + ms)); } catch (_) {}
}

let refreshing = null;
// Renueva el token si está por caducar. Devuelve el token vigente (o null).
export async function ensureFreshSession() {
  const session = readSession();
  if (!session || !session.access_token) return null;
  if (!porCaducar(session)) return session.access_token;
  if (!session.refresh_token || !navigator.onLine) return session.access_token;
  if (!refreshing) {
    if (enPausa()) return session.access_token;
    pausar(PAUSA_OK);
    const correr = () =>
      refreshSession(session)
        .catch(async (e) => {
          const st = e && e.status;
          // Solo un token rechazado (400/401/403) obliga a volver a entrar.
          // Un 429 (demasiadas peticiones), un 5xx o un fallo de red no cierran la sesión: se reintenta más tarde.
          if (st === 400 || st === 401 || st === 403) {
            const actual = readSession();
            // Si otra pestaña ya renovó el token, no cerrar la sesión.
            if (actual && actual.refresh_token !== session.refresh_token) return;
            localStorage.removeItem('viaje.session');
            // Sesión anulada por el servidor (contraseña cambiada, móvil perdido…): fuera también los datos.
            if (/^(refresh_token_|session_|user_(not_found|banned))/.test(e.codigo || '')) await accesoRetirado();
            setStatus({ state: SYNC_ENABLED ? 'idle' : 'disabled', message: 'La sesión caducó. Vuelve a entrar.' });
            window.dispatchEvent(new CustomEvent('viaje:auth'));
          } else {
            pausar(PAUSA_ERROR);
          }
        });
    // Un solo intento a la vez también entre pestañas, si el navegador lo permite.
    const lock = navigator.locks && navigator.locks.request ? navigator.locks.request('viaje-refresh', () => {
      const ahora = readSession();
      if (ahora && ahora.refresh_token !== session.refresh_token && !porCaducar(ahora)) return null; // otra pestaña ya lo hizo
      return correr();
    }) : correr();
    refreshing = Promise.resolve(lock).finally(() => {
      refreshing = null;
    });
  }
  await refreshing;
  const next = readSession();
  return next ? next.access_token : null;
}

export function setStatus(next) {
  status = { ...status, ...next };
  for (const fn of listeners) fn(status);
}

export function onStatus(fn) {
  listeners.add(fn);
  fn(status);
  return () => listeners.delete(fn);
}

// Se entra con el nombre: la función «entrar» busca la cuenta y limita los intentos.
export async function login(usuario, password) {
  let res;
  try {
    res = await fetch(`${baseUrl()}/functions/v1/entrar`, {
      method: 'POST',
      headers: { apikey: CONFIG.supabaseAnonKey, 'Content-Type': 'application/json', 'x-device-token': deviceToken() },
      body: JSON.stringify({ usuario, password }),
    });
  } catch (_) {
    throw new Error('No hay conexión con el servidor. Revisa internet y vuelve a probar.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(data.error || 'No se pudo iniciar sesión');
  // En un móvil compartido, lo que guardó otra persona (sus notas, sus archivos) se borra antes de entrar.
  const antes = localStorage.getItem(KEY_DUENO);
  // Si no consta de quién eran (versión anterior), se borran solo si no hay nada sin subir.
  const cola = pendientes();
  if (antes ? antes !== data.user.id : cola && !cola.size) await borrarDatosLocales();
  localStorage.setItem(KEY_DUENO, data.user.id);
  saveSession(data);
  try { localStorage.removeItem('viaje.refreshPausa'); } catch (_) {}
  setStatus({ state: 'idle', message: 'Sesión iniciada' });
  return data;
}

// Vacía de este móvil el viaje y los archivos descargados. El identificador del móvil se conserva.
export async function borrarDatosLocales() {
  await resetAll().catch(() => {});
  await wipeFiles().catch(() => {});
  for (const k of ['viaje.profile', 'viaje.uploadQueue', 'viaje.archivosEnNube']) localStorage.removeItem(k);
  guardarPendientes(new Set());
  if ('caches' in window) await caches.delete('viaje-share').catch(() => {});
}

// Cierra la sesión en el servidor (el token deja de valer) y borra los datos de este móvil.
// Devuelve false si quedaban cambios sin subir: entonces los datos se conservan para no perderlos.
export async function logout() {
  const espera = (p, ms) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
  if (hayPendientes() && navigator.onLine) await espera(pushAll(), 4000);
  const s = readSession();
  if (s && s.access_token && navigator.onLine) {
    await espera(fetch(`${baseUrl()}/auth/v1/logout?scope=local`, { method: 'POST', headers: headers() }), 4000);
  }
  localStorage.removeItem('viaje.session');
  localStorage.removeItem('viaje.profile');
  const limpio = !hayPendientes();
  if (limpio) await borrarDatosLocales();
  setStatus({ state: SYNC_ENABLED ? 'idle' : 'disabled', message: 'Sesión cerrada' });
  return limpio;
}

// Si el administrador ha quitado el acceso a este móvil, no se dejan aquí los datos del viaje.
export async function accesoRetirado() {
  if (!hayPendientes()) await borrarDatosLocales();
}

// ¿El servidor sigue reconociendo esta sesión y este móvil? null = no se pudo saber.
async function accesoVigente() {
  try {
    const e = await rest('rpc/estado_acceso', { method: 'POST', body: '{}' });
    return !!(e && e.dispositivo_ok);
  } catch (_) {
    return null;
  }
}
function avisarSinAcceso() {
  window.dispatchEvent(new CustomEvent('viaje:acceso'));
}

export function currentUser() {
  try {
    const raw = localStorage.getItem('viaje.session');
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s.user || null;
  } catch (_) {
    return null;
  }
}

export function saveSession(data) {
  const prev = readSession() || {};
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || prev.refresh_token,
    expires_in: data.expires_in || 3600,
    expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    user: data.user || prev.user,
  };
  localStorage.setItem('viaje.session', JSON.stringify(session));
}

async function refreshSession(session) {
  const res = await fetch(`${baseUrl()}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  if (!res.ok) {
    const err = new Error('refresh failed');
    err.status = res.status;
    const cuerpo = await res.json().catch(() => ({}));
    err.codigo = String(cuerpo.error_code || cuerpo.code || '');
    throw err;
  }
  saveSession(await res.json());
}

async function rest(path, options = {}) {
  if (!SYNC_ENABLED) throw new Error('Sync no configurado');
  await ensureFreshSession();
  const res = await fetch(`${baseUrl()}/rest/v1/${path}`, {
    ...options,
    headers: headers(options.headers),
  });
  if (!res.ok) {
    let detail = '';
    try {
      detail = JSON.stringify(await res.json());
    } catch (_) {
      /* noop */
    }
    throw new Error(`Supabase ${res.status}: ${detail}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function pull() {
  if (!SYNC_ENABLED) return false;
  if (!currentUser() || !navigator.onLine) return false;
  setStatus({ state: 'syncing', message: 'Descargando…' });
  try {
    const rows = [];
    const PAGE = 1000;
    for (let offset = 0; ; offset += PAGE) {
      const page = await rest(`${TABLE}?select=id,collection,deleted,updated_at,created_at,data&order=id&limit=${PAGE}&offset=${offset}`);
      rows.push(...(page || []));
      if (!page || page.length < PAGE) break;
    }
    // Sin acceso, el servidor no da error: devuelve una lista vacía.
    if (!rows.length && allLocal().length && (await accesoVigente()) === false) {
      avisarSinAcceso();
      throw new Error('Este móvil ya no tiene acceso al viaje');
    }
    const remote = rows.map((row) => ({
      ...(row.data || {}),
      id: row.id,
      collection: row.collection,
      updated_at: row.updated_at,
      created_at: row.created_at,
      deleted: row.deleted,
    }));
    await applyRemote(remote);
    await dedupeLocal();
    setStatus({ state: 'ok', message: 'Sincronizado', last: new Date() });
    return true;
  } catch (e) {
    setStatus({ state: 'error', message: e.message });
    return false;
  }
}

function rowFor(item) {
  const data = { ...item };
  delete data.id;
  delete data.collection;
  delete data.updated_at;
  delete data.created_at;
  delete data.deleted;
  return {
    id: item.id,
    collection: item.collection,
    deleted: !!item.deleted,
    updated_at: item.updated_at,
    created_at: item.created_at,
    data,
  };
}

export async function pushItem(item) {
  if (!SYNC_ENABLED || !item) return;
  const p = pendientes() || new Set();
  p.add(item.id);
  guardarPendientes(p);
  if (!currentUser() || !getSetting('autoSync')) return;
  if (!networkAllowed()) return;
  schedulePush();
}

function networkAllowed() {
  if (!getSetting('syncWifiOnly')) return true;
  const c = navigator.connection;
  if (!c || !c.type) return true;
  return c.type === 'wifi' || c.type === 'ethernet';
}

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushAll, 1200);
}

// Sube solo lo cambiado aquí: así un móvil atrasado no pisa lo que otra persona editó después.
export function pushAll() {
  if (!SYNC_ENABLED || !currentUser() || !navigator.onLine) return Promise.resolve();
  if (!subiendo) subiendo = subirPendientes().finally(() => (subiendo = null));
  return subiendo;
}

async function subirPendientes() {
  const ids = pendientes() || new Set();
  const rows = [...ids].map(getItem).filter((i) => i && i.updated_at).map(rowFor);
  if (!rows.length) {
    if (ids.size) guardarPendientes(new Set());
    return;
  }
  const hecho = (lote) => {
    // Si algo se volvió a editar mientras subía, sigue pendiente.
    const p = pendientes() || new Set();
    for (const r of lote) {
      const local = getItem(r.id);
      if (!local || local.updated_at === r.updated_at) p.delete(r.id);
    }
    guardarPendientes(p);
  };
  const subir = async (lote) => {
    try {
      await rest(`${TABLE}?on_conflict=id`, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(lote),
      });
    } catch (e) {
      if (!/Supabase 403|"code":"(23514|54000)"/.test(String(e && e.message))) throw e;
      // Si lo que falla es el acceso, no se descarta nada: seguirá pendiente.
      const vigente = await accesoVigente();
      if (!vigente) {
        if (vigente === false) avisarSinAcceso();
        throw e;
      }
      // El servidor rechaza alguna fila (p. ej. una nota ajena): se busca partiendo el lote y se descarta solo esa.
      if (lote.length > 1) {
        const mitad = Math.ceil(lote.length / 2);
        await subir(lote.slice(0, mitad));
        await subir(lote.slice(mitad));
        return;
      }
    }
    hecho(lote);
  };
  try {
    setStatus({ state: 'syncing', message: 'Subiendo…' });
    for (let i = 0; i < rows.length; i += 500) await subir(rows.slice(i, i + 500));
    reintentar = 0;
    setStatus({ state: 'ok', message: 'Sincronizado', last: new Date() });
  } catch (e) {
    reintentar = Date.now() + 30000;
    setStatus({ state: 'error', message: e.message });
  }
}

export async function syncNow({ quiet = false } = {}) {
  if (!SYNC_ENABLED) {
    toast('Configura Supabase en js/config.js', 'error');
    return false;
  }
  if (!currentUser()) {
    toast('Inicia sesión para sincronizar', 'error');
    return false;
  }
  if (!navigator.onLine) {
    toast('Sin conexión: se sincronizará al volver la red', 'info');
    return false;
  }
  await pushAll();
  const ok = await pull();
  if (!quiet) toast(ok && status.state !== 'error' ? 'Sincronización completada' : 'No se pudo sincronizar: ' + (status.message || ''), ok ? 'success' : 'error');
  return ok;
}

export function initSync() {
  setSyncHook(pushItem);
  if (currentUser() && currentUser().id && !localStorage.getItem(KEY_DUENO)) localStorage.setItem(KEY_DUENO, currentUser().id);
  if (!SYNC_ENABLED) {
    setStatus({ state: 'disabled', message: 'Solo local' });
    return;
  }
  addEventListener('online', () => {
    if (currentUser() && getSetting('autoSync') && networkAllowed()) pushAll().then(pull);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && currentUser() && getSetting('autoSync') && networkAllowed()) pull();
  });

  // Primera vez con esta versión: se sube todo una vez (el servidor ignora lo que esté más viejo).
  if (!pendientes()) guardarPendientes(new Set(allLocal().map((i) => i.id)));
  localStorage.removeItem('viaje.pushApartados');

  if (currentUser()) (getSetting('autoSync') && networkAllowed() ? pushAll() : Promise.resolve()).then(pull);

  setInterval(() => {
    if (!SYNC_ENABLED || !currentUser() || !getSetting('autoSync') || !networkAllowed()) return;
    if (Date.now() < reintentar || !hayPendientes()) return;
    pushAll();
  }, 5000);

  function schedulePullLoop() {
    const secs = Math.max(30, Number(getSetting('pullInterval')) || 60);
    setTimeout(() => {
      if (SYNC_ENABLED && currentUser() && getSetting('autoSync') && networkAllowed()) pull();
      schedulePullLoop();
    }, secs * 1000);
  }
  schedulePullLoop();
}
