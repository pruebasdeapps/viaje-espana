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

import { createClient } from 'jsr:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const DOMINIO = Deno.env.get('FAMILIA_EMAIL_DOMAIN') ?? 'familia.viaje-espana.app';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function slug(nombre: string) {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

Deno.serve(async (req) => {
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
      if (!nombre) return json({ error: 'Falta el nombre' }, 400);
      if (password.length < 6) return json({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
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
      return json({ ok: true, perfil: { user_id: created.user.id, nombre, rol, email } });
    }

    if (accion === 'contrasena') {
      const password = String(body.password ?? '');
      if (password.length < 6) return json({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
      const { error } = await admin.auth.admin.updateUserById(String(body.user_id), { password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (accion === 'eliminar') {
      const id = String(body.user_id ?? '');
      if (id === who.user.id) return json({ error: 'No puedes eliminar tu propio perfil' }, 400);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
