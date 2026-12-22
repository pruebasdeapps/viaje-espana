import { CONFIG, SYNC_ENABLED } from './config.js';
import { applyRemote, allLocal, get as getItem, setSyncHook, dedupeLocal } from './store.js';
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
        .catch((e) => {
          const st = e && e.status;
          // Solo un token rechazado (400/401/403) obliga a volver a entrar.
          // Un 429 (demasiadas peticiones), un 5xx o un fallo de red no cierran la sesión: se reintenta más tarde.
          if (st === 400 || st === 401 || st === 403) {
            const actual = readSession();
            // Si otra pestaña ya renovó el token, no cerrar la sesión.
            if (actual && actual.refresh_token !== session.refresh_token) return;
            localStorage.removeItem('viaje.session');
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

export async function login(email, password) {
  const res = await fetch(`${baseUrl()}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.msg || 'Credenciales inválidas');
  saveSession(data);
  try { localStorage.removeItem('viaje.refreshPausa'); } catch (_) {}
  setStatus({ state: 'idle', message: 'Sesión iniciada' });
  return data;
}

export async function logout() {
  // Antes de salir se sube lo pendiente (sin esperar más de 4 s).
  if (hayPendientes() && navigator.onLine) await Promise.race([pushAll().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  localStorage.removeItem('viaje.session');
  localStorage.removeItem('viaje.profile');
  setStatus({ state: SYNC_ENABLED ? 'idle' : 'disabled', message: 'Sesión cerrada' });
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

function saveSession(data) {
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
      if (!/Supabase 403/.test(String(e && e.message))) throw e;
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
