// Supabase Edge Function: gestión de perfiles de la familia (solo administrador).
//
// Despliegue:  supabase functions deploy admin-usuarios
// Usa SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY, que Supabase
// inyecta automáticamente en las funciones. La clave de servicio NUNCA llega al navegador.
//
// Acciones (POST JSON { accion, ... }):
//   listar                         → perfiles con su último acceso
//   crear      { nombre, password }  → siempre como miembro
//   contrasena { user_id, password }
//   eliminar   { user_id }
//   ocultar_correos                → correos internos de acceso al azar
//   codigos                        → códigos de acceso de todos (solo admin)
//   nuevo_codigo { user_id }       → genera (o regenera) el código de esa persona
//   dispositivos                   → dispositivos autorizados de cada persona
//   revocar_dispositivo { id }     → quita la autorización a un dispositivo

import { createClient } from 'jsr:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const DOMINIO = Deno.env.get('FAMILIA_EMAIL_DOMAIN') ?? 'familia.viaje-espana.app';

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

// Correo interno al azar: conocer el nombre de alguien no sirve para atacar su cuenta.
const correoNuevo = () => `${crypto.randomUUID()}@${DOMINIO}`;
const correoOculto = (e: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}@/i.test(e ?? '');

// Código legible de 8 caracteres sin letras confusas (0/O, 1/I/L)
function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const raw = [...bytes].map((b) => abc[b % abc.length]).join('');
  return raw.slice(0, 4) + '-' + raw.slice(4);
}

Deno.serve(async (req) => {
  const cors = corsFor(req, 'POST, OPTIONS');
  const json = jsonWith({ ...cors, 'Cache-Control': 'no-store' });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  try {
    const auth = req.headers.get('Authorization') ?? '';
    const userClient = createClient(URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: auth, 'x-device-token': req.headers.get('x-device-token') ?? '' } } });
    const { data: who, error: whoErr } = await userClient.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (whoErr || !who?.user) return json({ error: 'Sesión no válida' }, 401);

    // La base de datos decide: administrador + sesión viva + móvil autorizado.
    const { data: estado, error: eErr } = await userClient.rpc('estado_acceso');
    if (eErr) throw eErr;
    if (!estado?.dispositivo_ok) return json({ error: 'Este dispositivo no está autorizado' }, 403);
    if (!estado?.es_admin) return json({ error: 'Solo el administrador puede gestionar perfiles' }, 403);

    const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));
    const accion = body?.accion;

    if (accion === 'listar') {
      const { data: perfiles, error } = await admin.from('profiles').select('user_id,nombre,rol,email,created_at').order('created_at');
      if (error) throw error;
      const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
      const last = new Map((users?.users ?? []).map((u) => [u.id, u.last_sign_in_at]));
      return json({
        perfiles: (perfiles ?? []).map(({ email, ...p }) => ({ ...p, ultimo_acceso: last.get(p.user_id) ?? null })),
        correos_visibles: (perfiles ?? []).filter((p) => !correoOculto(p.email)).length,
      });
    }

    if (accion === 'crear') {
      const nombre = String(body.nombre ?? '').trim();
      const password = String(body.password ?? '');
      const rol = 'miembro'; // no se crean más administradores desde la app
      if (!nombre || nombre.length > 40) return json({ error: 'El nombre es obligatorio (máximo 40 caracteres)' }, 400);
      const mal = claveDebil(password, nombre);
      if (mal) return json({ error: mal }, 400);
      const { data: dup } = await admin.from('profiles').select('user_id').ilike('nombre', nombre.replace(/[\\%_]/g, '\\$&')).maybeSingle();
      if (dup) return json({ error: 'Ya existe un perfil con ese nombre' }, 409);

      const email = correoNuevo();
      const { data: created, error: cErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { nombre },
      });
      if (cErr || !created?.user) return json({ error: 'No se pudo crear la cuenta. Prueba con otra contraseña.' }, 400);

      const { error: pErr } = await admin.from('profiles').insert({ user_id: created.user.id, nombre, rol, email });
      if (pErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return json({ error: 'No se pudo crear el perfil' }, 400);
      }
      const code = newCode();
      await admin.from('access_codes').upsert({ user_id: created.user.id, code, updated_at: new Date().toISOString() });
      return json({ ok: true, codigo: code, perfil: { user_id: created.user.id, nombre, rol } });
    }

    if (accion === 'contrasena') {
      const password = String(body.password ?? '');
      const id = String(body.user_id ?? '');
      if (!UUID.test(id)) return json({ error: 'Usuario no válido' }, 400);
      const { data: p } = await admin.from('profiles').select('nombre').eq('user_id', id).maybeSingle();
      if (!p) return json({ error: 'Ese perfil no existe' }, 404);
      const mal = claveDebil(password, p.nombre);
      if (mal) return json({ error: mal }, 400);
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      if (error) return json({ error: 'No se pudo cambiar la contraseña. Prueba con otra.' }, 400);
      // Quien tuviera la contraseña anterior queda fuera. El administrador no se cierra a sí mismo.
      if (id !== who.user.id) await admin.rpc('cerrar_sesiones', { p_user: id });
      return json({ ok: true });
    }

    if (accion === 'eliminar') {
      const id = String(body.user_id ?? '');
      if (!UUID.test(id)) return json({ error: 'Usuario no válido' }, 400);
      if (id === who.user.id) return json({ error: 'No puedes eliminar tu propio perfil' }, 400);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json({ error: 'No se pudo completar la operación' }, 400);
      return json({ ok: true });
    }

    // Cambia los correos internos de acceso por otros imposibles de adivinar. Nadie los usa: se entra con el nombre.
    if (accion === 'ocultar_correos') {
      const { data: perfiles, error } = await admin.from('profiles').select('user_id,email');
      if (error) throw error;
      let n = 0;
      for (const p of (perfiles ?? []).filter((x) => !correoOculto(x.email))) {
        const email = correoNuevo();
        const { error: uErr } = await admin.auth.admin.updateUserById(p.user_id, { email, email_confirm: true });
        if (uErr) throw uErr;
        const { error: pErr } = await admin.from('profiles').update({ email }).eq('user_id', p.user_id);
        if (pErr) {
          await admin.auth.admin.updateUserById(p.user_id, { email: p.email, email_confirm: true }); // sin esto no podría entrar
          throw pErr;
        }
        n++;
      }
      return json({ ok: true, cambiados: n });
    }

    if (accion === 'codigos') {
      const { data: perfiles } = await admin.from('profiles').select('user_id,nombre,rol').order('nombre');
      const { data: codes } = await admin.from('access_codes').select('user_id,code,updated_at');
      const m = new Map((codes ?? []).map((c) => [c.user_id, c]));
      return json({ codigos: (perfiles ?? []).map((p) => ({ ...p, codigo: m.get(p.user_id)?.code ?? null, actualizado: m.get(p.user_id)?.updated_at ?? null })) });
    }

    if (accion === 'nuevo_codigo') {
      const id = String(body.user_id ?? '');
      if (!UUID.test(id)) return json({ error: 'Usuario no válido' }, 400);
      const code = newCode();
      const { error } = await admin.from('access_codes').upsert({ user_id: id, code, updated_at: new Date().toISOString() });
      if (error) return json({ error: 'No se pudo completar la operación' }, 400);
      // Un código nuevo invalida los dispositivos anteriores de esa persona (salvo el del propio admin actual)
      if (body.revocar !== false && id !== who.user.id) await admin.from('devices').delete().eq('user_id', id);
      return json({ ok: true, codigo: code });
    }

    if (accion === 'dispositivos') {
      const { data } = await admin.from('devices').select('id,user_id,nombre,created_at,last_seen').order('created_at', { ascending: false });
      return json({ dispositivos: data ?? [] });
    }

    if (accion === 'revocar_dispositivo') {
      if (!UUID.test(String(body.id ?? ''))) return json({ error: 'Dispositivo no válido' }, 400);
      const { error } = await admin.from('devices').delete().eq('id', String(body.id ?? ''));
      if (error) return json({ error: 'No se pudo completar la operación' }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    console.error('admin-usuarios', e);
    return json({ error: 'Error interno' }, 500);
  }
});
