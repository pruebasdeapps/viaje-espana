// Perfiles de la familia: quién soy, quién es admin y gestión de cuentas.
import { CONFIG, SYNC_ENABLED } from './config.js';
import { ensureFreshSession, currentUser } from './sync.js';
import { get as getSetting, setMany } from './settings.js';
import { deviceToken, deviceName } from './device.js';

const KEY_ME = 'viaje.profile';
const KEY_LIST = 'viaje.perfiles';

// 'unknown' (sin comprobar), 'ready' (tabla de perfiles disponible), 'legacy' (servidor sin perfiles aún)
let mode = 'unknown';
const listeners = new Set();

const base = () => CONFIG.supabaseUrl.replace(/\/$/, '');

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}
function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {
    /* noop */
  }
}

function emit() {
  for (const fn of listeners) fn(myProfile());
}
export function onProfile(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function profilesMode() {
  return mode;
}

// «Probar como usuario»: solo dura mientras la pestaña está abierta y solo cambia lo que se ve.
export function verComo() {
  try {
    return sessionStorage.getItem('viaje.verComo') || '';
  } catch {
    return '';
  }
}

export function setVerComo(nombre) {
  try {
    if (nombre) sessionStorage.setItem('viaje.verComo', nombre);
    else sessionStorage.removeItem('viaje.verComo');
  } catch {}
}

export function myProfile() {
  const p = read(KEY_ME);
  const u = currentUser();
  if (!p || !u || (u.id && p.user_id && u.id !== p.user_id)) return null;
  const vc = verComo();
  return vc ? { ...p, nombre: vc, rol: 'miembro' } : p;
}

export function isAdmin() {
  if (verComo()) return false;
  const p = myProfile();
  // Sin sistema de perfiles en el servidor, todos tienen las opciones de siempre.
  if (mode !== 'ready') return true;
  return !!p && p.rol === 'admin';
}

export function cachedLoginList() {
  return read(KEY_LIST) || [];
}

function applyProfileToSettings(p, list) {
  const people = new Set(getSetting('people') || []);
  for (const x of list || []) if (x.nombre) people.add(x.nombre);
  const patch = { people: [...people] };
  if (p && p.nombre) patch.currentPerson = p.nombre;
  setMany(patch);
}

async function headers(extra = {}) {
  const token = (await ensureFreshSession()) || CONFIG.supabaseAnonKey;
  return { apikey: CONFIG.supabaseAnonKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'x-device-token': deviceToken(), ...extra };
}

function isMissingSchema(status, body) {
  const code = body && (body.code || '');
  return status === 404 || code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883';
}

// Lista pública de nombres para la pantalla de entrada.
let listaEnCurso = null;
let listaHora = 0;
export async function fetchLoginList() {
  if (!SYNC_ENABLED) return [];
  // Una sola petición a la vez y como mucho una cada 30 s: evita ráfagas si la pantalla se repinta muchas veces.
  if (listaEnCurso) return listaEnCurso;
  if (Date.now() - listaHora < 30000 && mode === 'ready') return cachedLoginList();
  listaEnCurso = pedirLista().finally(() => {
    listaEnCurso = null;
    listaHora = Date.now();
  });
  return listaEnCurso;
}

async function pedirLista() {
  try {
    const res = await fetch(base() + '/rest/v1/rpc/perfiles_login', {
      method: 'POST',
      headers: { apikey: CONFIG.supabaseAnonKey, Authorization: 'Bearer ' + CONFIG.supabaseAnonKey, 'Content-Type': 'application/json' },
      body: '{}',
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      if (isMissingSchema(res.status, body)) {
        mode = 'legacy';
        write(KEY_LIST, []);
      }
      return cachedLoginList();
    }
    mode = 'ready';
    const list = Array.isArray(body) ? body : [];
    write(KEY_LIST, list);
    return list;
  } catch (_) {
    return cachedLoginList();
  }
}

// Carga mi perfil tras iniciar sesión. Devuelve { status: 'ok'|'none'|'legacy'|'offline', profile, hasAdmin }
export async function loadMyProfile() {
  const u = currentUser();
  if (!SYNC_ENABLED || !u) return { status: 'legacy', profile: null };
  try {
    const list = await fetchLoginList();
    if (mode === 'legacy') return { status: 'legacy', profile: null };
    let uid = u.id;
    if (!uid) return { status: 'offline', profile: myProfile() };
    // Estado de acceso (código personal / dispositivo autorizado)
    let estado = null;
    const er = await fetch(base() + '/rest/v1/rpc/estado_acceso', { method: 'POST', headers: await headers(), body: '{}' });
    if (er.ok) estado = await er.json().catch(() => null);
    if (estado && estado.tiene_perfil && estado.requiere_codigo && !estado.dispositivo_ok) {
      return { status: 'code', profile: null, hasAdmin: true };
    }
    const res = await fetch(base() + '/rest/v1/profiles?select=*&user_id=eq.' + encodeURIComponent(uid), { headers: await headers() });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      if (isMissingSchema(res.status, body)) {
        mode = 'legacy';
        return { status: 'legacy', profile: null };
      }
      return { status: 'offline', profile: myProfile() };
    }
    const p = Array.isArray(body) && body[0] ? body[0] : null;
    write(KEY_ME, p);
    applyProfileToSettings(p, list);
    emit();
    return { status: p ? 'ok' : 'none', profile: p, hasAdmin: list.some((x) => x.rol === 'admin') };
  } catch (_) {
    const p = myProfile();
    if (p) mode = 'ready';
    return { status: 'offline', profile: p };
  }
}

export function clearProfile() {
  write(KEY_ME, null);
  emit();
}

export async function claimAdmin(nombre) {
  const res = await fetch(base() + '/rest/v1/rpc/reclamar_admin', {
    method: 'POST',
    headers: await headers(),
    body: JSON.stringify({ p_nombre: nombre }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body && (body.message || body.msg)) || 'No se pudo configurar el administrador');
  return loadMyProfile();
}

// Llamadas de administrador (función de servidor con la clave de servicio).
export async function adminCall(accion, payload = {}) {
  const res = await fetch(base() + '/functions/v1/admin-usuarios', {
    method: 'POST',
    headers: await headers(),
    body: JSON.stringify({ accion, ...payload }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404) throw new Error('Falta desplegar la función «admin-usuarios» en Supabase');
    throw new Error(body.error || 'Error HTTP ' + res.status);
  }
  return body;
}

// Cada persona puede cambiar su propia contraseña.
export async function changeMyPassword(password) {
  if (!password || password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres');
  const res = await fetch(base() + '/auth/v1/user', {
    method: 'PUT',
    headers: await headers(),
    body: JSON.stringify({ password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.msg || body.error_description || 'No se pudo cambiar la contraseña');
  return true;
}

// Autoriza este dispositivo con el código personal que da el admin.
export async function verifyAccessCode(codigo) {
  const res = await fetch(base() + '/functions/v1/acceso', {
    method: 'POST',
    headers: await headers(),
    body: JSON.stringify({ codigo, device_token: deviceToken(), nombre_dispositivo: deviceName() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 && !body.error) throw new Error('Falta desplegar la función «acceso» en Supabase');
    throw new Error(body.error || 'No se pudo comprobar el código');
  }
  return true;
}

export const FAMILIA_PREDETERMINADA = ['Claudia', 'Marcela', 'Leonor', 'Roberto'];
