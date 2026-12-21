// Supabase Edge Function: gestión de perfiles de la familia (solo administrador).
//
// Despliegue:  supabase functions deploy admin-usuarios
// Usa SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY, que Supabase
// inyecta automáticamente en las funciones. La clave de servicio NUNCA llega al navegador.
//
// Acciones (POST JSON { accion, ... }):
//   listar                         → perfiles con su último acceso
//   crear      { nombre, password, rol? }
//   contrasena { user_id, password }
//   eliminar   { user_id }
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
const MIN_PASSWORD = 8;

// Código legible de 8 caracteres sin letras confusas (0/O, 1/I/L)
function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const raw = [...bytes].map((b) => abc[b % abc.length]).join('');
  return raw.slice(0, 4) + '-' + raw.slice(4);
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function slug(nombre: string) {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

Deno.serve(async (req) => {
  const cors = corsFor(req, 'POST, OPTIONS');
  const json = jsonWith(cors);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  try {
    const auth = req.headers.get('Authorization') ?? '';
    const userClient = createClient(URL, ANON, { global: { headers: { Authorization: auth } } });
    const { data: who, error: whoErr } = await userClient.auth.getUser();
    if (whoErr || !who?.user) return json({ error: 'Sesión no válida' }, 401);

    const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
    const { data: me } = await admin.from('profiles').select('rol').eq('user_id', who.user.id).maybeSingle();
    if (!me || me.rol !== 'admin') return json({ error: 'Solo el administrador puede gestionar perfiles' }, 403);

    // Si el admin ya tiene código, también se le exige estar en un dispositivo autorizado.
    const { data: myCode } = await admin.from('access_codes').select('user_id').eq('user_id', who.user.id).maybeSingle();
    if (myCode) {
      const th = await sha256(req.headers.get('x-device-token') ?? '');
      const { data: dev } = await admin.from('devices').select('id').eq('user_id', who.user.id).eq('token_hash', th).maybeSingle();
      if (!dev) return json({ error: 'Este dispositivo no está autorizado' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const accion = body?.accion;

    if (accion === 'listar') {
      const { data: perfiles, error } = await admin.from('profiles').select('*').order('created_at');
      if (error) throw error;
      const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
      const last = new Map((users?.users ?? []).map((u) => [u.id, u.last_sign_in_at]));
      return json({ perfiles: (perfiles ?? []).map((p) => ({ ...p, ultimo_acceso: last.get(p.user_id) ?? null })) });
    }

    if (accion === 'crear') {
      const nombre = String(body.nombre ?? '').trim();
      const password = String(body.password ?? '');
      const rol = body.rol === 'admin' ? 'admin' : 'miembro';
      if (!nombre || nombre.length > 40) return json({ error: 'El nombre es obligatorio (máximo 40 caracteres)' }, 400);
      if (password.length < MIN_PASSWORD || password.length > 72) return json({ error: `La contraseña debe tener entre ${MIN_PASSWORD} y 72 caracteres` }, 400);
      const { data: dup } = await admin.from('profiles').select('user_id').ilike('nombre', nombre).maybeSingle();
      if (dup) return json({ error: 'Ya existe un perfil con ese nombre' }, 409);

      const email = `${slug(nombre) || 'persona'}@${DOMINIO}`;
      const { data: created, error: cErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { nombre },
      });
      if (cErr || !created?.user) return json({ error: cErr?.message ?? 'No se pudo crear la cuenta' }, 400);

      const { error: pErr } = await admin.from('profiles').insert({ user_id: created.user.id, nombre, rol, email });
      if (pErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return json({ error: pErr.message }, 400);
      }
      const code = newCode();
      await admin.from('access_codes').upsert({ user_id: created.user.id, code, updated_at: new Date().toISOString() });
      return json({ ok: true, codigo: code, perfil: { user_id: created.user.id, nombre, rol, email } });
    }

    if (accion === 'contrasena') {
      const password = String(body.password ?? '');
      if (password.length < MIN_PASSWORD || password.length > 72) return json({ error: `La contraseña debe tener entre ${MIN_PASSWORD} y 72 caracteres` }, 400);
      if (!UUID.test(String(body.user_id ?? ''))) return json({ error: 'Usuario no válido' }, 400);
      const { error } = await admin.auth.admin.updateUserById(String(body.user_id), { password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (accion === 'eliminar') {
      const id = String(body.user_id ?? '');
      if (!UUID.test(id)) return json({ error: 'Usuario no válido' }, 400);
      if (id === who.user.id) return json({ error: 'No puedes eliminar tu propio perfil' }, 400);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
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
      if (error) return json({ error: error.message }, 400);
      // Un código nuevo invalida los dispositivos anteriores de esa persona (salvo el del propio admin actual)
      if (body.revocar !== false && id !== who.user.id) await admin.from('devices').delete().eq('user_id', id);
      return json({ ok: true, codigo: code });
    }

    if (accion === 'dispositivos') {
      const { data } = await admin.from('devices').select('id,user_id,nombre,created_at,last_seen').order('created_at', { ascending: false });
      return json({ dispositivos: data ?? [] });
    }

    if (accion === 'revocar_dispositivo') {
      if (!/^\d{1,12}$/.test(String(body.id ?? '')) && !UUID.test(String(body.id ?? ''))) return json({ error: 'Dispositivo no válido' }, 400);
      const { error } = await admin.from('devices').delete().eq('id', String(body.id ?? ''));
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    console.error('admin-usuarios', e);
    return json({ error: 'Error interno' }, 500);
  }
});
