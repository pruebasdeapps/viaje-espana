// Supabase Edge Function: inicio de sesión por nombre.
// Despliegue:  supabase functions deploy entrar --no-verify-jwt   (aún no hay sesión)
// POST { usuario, password } → sesión de Supabase Auth.
//
// El navegador nunca recibe los correos de acceso ni sabe quién es el administrador, y los
// intentos se limitan por persona y por conexión, contados antes de comprobar la contraseña.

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

// Límites: [máximo, minutos]
const POR_PERSONA_Y_RED = [8, 15];
const POR_RED = [30, 15];
const POR_PERSONA = [40, 60]; // ataques repartidos entre muchas redes; no afecta a un móvil ya autorizado

const MAL = 'Nombre o contraseña incorrectos';
const limpio = (s: unknown) => String(s ?? '').trim().normalize('NFC').toLowerCase();

Deno.serve(async (req) => {
  const cors = corsFor(req, 'POST, OPTIONS');
  const json = jsonWith({ ...cors, 'Cache-Control': 'no-store' });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 2048) return json({ error: MAL }, 400);
    const body = await req.json().catch(() => ({}));
    const usuario = limpio(body?.usuario);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!usuario || usuario.length > 120 || !password || password.length > 72) return json({ error: MAL }, 401);

    const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
    const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || '?';
    const red = (await sha256('red:' + ip)).slice(0, 24);
    const reservar = async (clave: string, [max, min]: number[]) => {
      const { data, error } = await db.rpc('reservar_intento', { p_clave: clave, p_max: max, p_minutos: min });
      if (error) throw error; // sin contador no se deja probar
      return Number(data) >= 0;
    };
    const lleno = () => json({ error: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.' }, 429);

    if (!(await reservar('red:' + red, POR_RED))) return lleno();

    const { data: perfiles, error: pErr } = await db.from('profiles').select('user_id,nombre,email');
    if (pErr) throw pErr;
    const p = (perfiles ?? []).find((x) => limpio(x.nombre) === usuario || limpio(x.email) === usuario);
    // Un nombre que no existe pasa por los mismos pasos y tarda lo mismo.
    const quien = p?.user_id ?? 'nadie:' + (await sha256(usuario)).slice(0, 24);
    const claveMia = 'entrar:' + quien + ':' + red;
    if (!(await reservar(claveMia, POR_PERSONA_Y_RED))) return lleno();

    const token = req.headers.get('x-device-token') ?? '';
    let conocido = false;
    if (p && token.length >= 32 && token.length <= 200) {
      const { data: d } = await db.from('devices').select('id').eq('user_id', p.user_id).eq('token_hash', await sha256(token)).maybeSingle();
      conocido = !!d;
    }
    if (!conocido && !(await reservar('entrar:' + quien, POR_PERSONA))) return lleno();

    const res = await fetch(URL + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: ANON, 'Content-Type': 'application/json', 'User-Agent': (req.headers.get('user-agent') ?? '').slice(0, 300) },
      body: JSON.stringify({ email: p?.email ?? crypto.randomUUID() + '@nadie.invalid', password }),
    });
    const s = await res.json().catch(() => ({}));
    if (res.status === 429) return lleno();
    if (res.status >= 500) throw new Error('auth ' + res.status);
    if (!res.ok || !s.access_token || s.user?.id !== p?.user_id) return json({ error: MAL }, 401);

    await db.rpc('liberar_intentos', { p_claves: [claveMia] });
    return json({
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_in: s.expires_in,
      token_type: s.token_type,
      user: { id: s.user.id },
    });
  } catch (e) {
    console.error('entrar', e);
    return json({ error: 'No se pudo entrar. Vuelve a intentarlo en un momento.' }, 500);
  }
});
