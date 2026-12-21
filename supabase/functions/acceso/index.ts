// Supabase Edge Function: autoriza un dispositivo con el código de acceso personal.
// Despliegue:  supabase functions deploy acceso
// POST { codigo, device_token, nombre_dispositivo } con la sesión del usuario.
// Bloquea 15 minutos tras 5 intentos fallidos.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const MAX_FALLOS = 5;
const VENTANA_MIN = 15;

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

Deno.serve(async (req) => {
  const cors = corsFor(req, 'POST, OPTIONS');
  const json = jsonWith(cors);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try {
    const userClient = createClient(URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: who } = await userClient.auth.getUser();
    const uid = who?.user?.id;
    if (!uid) return json({ error: 'Sesión no válida' }, 401);

    const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));
    const token = String(body.device_token ?? '');
    if (token.length < 32 || token.length > 200) return json({ error: 'Dispositivo no válido' }, 400);
    if (String(body.codigo ?? '').length > 40) return json({ error: 'Código no válido' }, 400);

    const desde = new Date(Date.now() - VENTANA_MIN * 60000).toISOString();
    const { count } = await admin.from('access_attempts').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('ok', false).gte('created_at', desde);
    if ((count ?? 0) >= MAX_FALLOS) return json({ error: `Demasiados intentos. Espera ${VENTANA_MIN} minutos.` }, 429);

    const { data: row } = await admin.from('access_codes').select('code').eq('user_id', uid).maybeSingle();
    if (!row) return json({ error: 'Aún no tienes código: pídeselo al administrador' }, 404);

    const ok = sameText(normalize(body.codigo), normalize(row.code));
    await admin.from('access_attempts').insert({ user_id: uid, ok });
    if (!ok) {
      const quedan = Math.max(0, MAX_FALLOS - (count ?? 0) - 1);
      return json({ error: `Código incorrecto. Te quedan ${quedan} intentos.` }, 403);
    }

    const token_hash = await sha256(token);
    const { error } = await admin
      .from('devices')
      .upsert({ user_id: uid, token_hash, nombre: String(body.nombre_dispositivo ?? '').slice(0, 80) || 'Dispositivo', last_seen: new Date().toISOString() }, { onConflict: 'token_hash' });
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    console.error('acceso', e);
    return json({ error: 'Error interno' }, 500);
  }
});
