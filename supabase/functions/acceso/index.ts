// Supabase Edge Function: autoriza un móvil y cambia la contraseña propia.
// Despliegue:  supabase functions deploy acceso
// POST, siempre con la sesión del usuario:
//   { codigo, device_token, nombre_dispositivo }                 → autoriza este móvil con el código personal
//   { accion: 'registrar', device_token, nombre_dispositivo }    → solo sesiones abiertas antes del código obligatorio
//   { accion: 'contrasena', actual, nueva }                      → cambia la contraseña y cierra las demás sesiones
// Máximo 5 códigos cada 15 minutos y 20 al día.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

// CORS: solo la app (producción, sus vistas previas y localhost). Más orígenes: secreto ORIGENES_PERMITIDOS (separados por comas).
const ORIGENES = ['https://viaje-espana-ashy.vercel.app', 'http://localhost:8123', 'http://127.0.0.1:8123', ...(Deno.env.get('ORIGENES_PERMITIDOS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)];
const PREVIEW = /^https:\/\/viaje-espana-[a-z0-9-]+-cbs-56be\.vercel\.app$/;
function corsFor(req: Request, methods: string) {
  const origin = req.headers.get('Origin') ?? '';
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-device-token',
    'Access-Control-Allow-Methods': methods,
    Vary: 'Origin',
  };
  if (ORIGENES.includes(origin) || PREVIEW.test(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const jsonWith = (cors: Record<string, string>) => (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Comparación en tiempo constante
function sameText(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const normalize = (c: string) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Contraseñas nuevas: 10 caracteres o más y nada evidente. Devuelve el motivo, o '' si vale.
function claveDebil(p: string, nombre: string) {
  if (p.length < 10 || new TextEncoder().encode(p).length > 72) return 'La contraseña debe tener entre 10 y 72 caracteres';
  if (/^\d+$/.test(p)) return 'No uses solo números';
  if (new Set(p.toLowerCase()).size < 5) return 'Usa caracteres más variados';
  const n = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (n.length > 2 && q.includes(n)) return 'No pongas tu nombre en la contraseña';
  if (/^(password|contrasena|qwerty|12345|abc123|brujula|viaje|espana)/.test(q)) return 'Esa contraseña es fácil de adivinar';
  return '';
}

// El token ya está comprobado con getUser(); aquí solo se lee qué sesión es.
function sesionDe(auth: string) {
  try {
    const b = auth.replace(/^Bearer\s+/i, '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return String(JSON.parse(atob(b)).session_id ?? '');
  } catch (_) {
    return '';
  }
}

Deno.serve(async (req) => {
  const cors = corsFor(req, 'POST, OPTIONS');
  const json = jsonWith({ ...cors, 'Cache-Control': 'no-store' });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const deviceHeader = req.headers.get('x-device-token') ?? '';
    const userClient = createClient(URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: auth, 'x-device-token': deviceHeader } } });
    const { data: who } = await userClient.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    const uid = who?.user?.id;
    if (!uid) return json({ error: 'Sesión no válida' }, 401);
    const sesion = sesionDe(auth);

    const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
    const reservar = async (clave: string, max: number, min: number) => {
      const { data, error } = await admin.rpc('reservar_intento', { p_clave: clave, p_max: max, p_minutos: min });
      if (error) throw error; // sin contador no se deja probar
      return Number(data);
    };
    const body = await req.json().catch(() => ({}));

    if (body?.accion === 'contrasena') {
      const { data: estado } = await userClient.rpc('estado_acceso');
      if (!estado?.dispositivo_ok) return json({ error: 'Este móvil no está autorizado' }, 403);
      const actual = typeof body.actual === 'string' ? body.actual : '';
      const nueva = typeof body.nueva === 'string' ? body.nueva : '';
      const { data: yo } = await admin.from('profiles').select('nombre').eq('user_id', uid).maybeSingle();
      const mal = claveDebil(nueva, yo?.nombre ?? '');
      if (mal) return json({ error: mal }, 400);
      if (nueva === actual) return json({ error: 'La contraseña nueva tiene que ser distinta' }, 400);
      if ((await reservar('clave:' + uid, 5, 15)) < 0) return json({ error: 'Demasiados intentos. Espera 15 minutos.' }, 429);
      const prueba = await fetch(URL + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: ANON, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: who.user!.email, password: actual.slice(0, 72) }),
      });
      if (prueba.status === 429 || prueba.status >= 500) return json({ error: 'No se pudo comprobar. Prueba en un momento.' }, 503);
      if (!prueba.ok) return json({ error: 'La contraseña actual no es correcta' }, 403);
      const { error } = await admin.auth.admin.updateUserById(uid, { password: nueva });
      if (error) return json({ error: 'No se pudo cambiar la contraseña. Prueba con otra.' }, 400);
      // Fuera todas las sesiones (también las de quien supiera la contraseña vieja) y una nueva para este móvil.
      await admin.rpc('cerrar_sesiones', { p_user: uid });
      await admin.rpc('liberar_intentos', { p_claves: ['clave:' + uid] });
      const otra = await fetch(URL + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: ANON, 'Content-Type': 'application/json', 'User-Agent': (req.headers.get('user-agent') ?? '').slice(0, 300) },
        body: JSON.stringify({ email: who.user!.email, password: nueva }),
      });
      const s = otra.ok ? await otra.json().catch(() => null) : null;
      return json({ ok: true, sesion: s?.access_token ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in, user: { id: uid } } : null });
    }

    const token = String(body.device_token ?? '');
    if (token.length < 32 || token.length > 200) return json({ error: 'Dispositivo no válido' }, 400);
    const nombre = String(body.nombre_dispositivo ?? '').slice(0, 80) || 'Dispositivo';
    const token_hash = await sha256(token);

    if (body?.accion === 'registrar') {
      if (!UUID.test(sesion)) return json({ error: 'Sesión no válida' }, 401);
      const { data, error } = await admin.rpc('registrar_confianza', { p_user: uid, p_session: sesion, p_hash: token_hash, p_nombre: nombre });
      if (error) throw error;
      return data ? json({ ok: true }) : json({ error: 'Escribe tu código de acceso' }, 403);
    }

    const codigo = normalize(body.codigo);
    if (!codigo || codigo.length > 40) return json({ error: 'Código no válido' }, 400);
    const { data: row } = await admin.from('access_codes').select('code').eq('user_id', uid).maybeSingle();
    if (!row) return json({ error: 'Aún no tienes código: pídeselo al administrador' }, 404);

    const quedan = await reservar('codigo:' + uid, 5, 15);
    if (quedan < 0) return json({ error: 'Demasiados intentos. Espera 15 minutos.' }, 429);
    if ((await reservar('codigo-dia:' + uid, 20, 1440)) < 0) return json({ error: 'Demasiados intentos por hoy. Pide un código nuevo al administrador.' }, 429);

    const ok = sameText(codigo, normalize(row.code));
    await admin.from('access_attempts').insert({ user_id: uid, ok });
    if (!ok) return json({ error: `Código incorrecto. Te quedan ${quedan} intentos.` }, 403);

    const { error } = await admin
      .from('devices')
      .upsert({ user_id: uid, token_hash, nombre, last_seen: new Date().toISOString() }, { onConflict: 'token_hash' });
    if (error) throw error;
    await admin.rpc('liberar_intentos', { p_claves: ['codigo:' + uid, 'codigo-dia:' + uid] });
    return json({ ok: true });
  } catch (e) {
    console.error('acceso', e);
    return json({ error: 'Error interno' }, 500);
  }
});
