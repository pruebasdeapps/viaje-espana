// Supabase Edge Function: tipo de cambio oficial Sol peruano por Euro.
// Fuente: Banco Central de Reserva del Perú (BCRPData), serie PD04648PD
// «TC Euro (S/ por Euro) - Venta». Se publica en días hábiles; se devuelve el último dato.
//
// Despliegue:  supabase functions deploy tipo-cambio --no-verify-jwt
// (es un dato público, no necesita sesión)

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

const MESES: Record<string, string> = {
  jan: '01', ene: '01', feb: '02', mar: '03', apr: '04', abr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dec: '12', dic: '12',
};

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function parsePeriod(name: string) {
  // "16.Dic.26" → "2026-12-16"
  const m = name.match(/^(\d{1,2})\.([A-Za-z]{3})\.(\d{2})$/);
  if (!m) return null;
  const mm = MESES[m[2].toLowerCase()];
  return mm ? `20${m[3]}-${mm}-${m[1].padStart(2, '0')}` : null;
}

let cache: { at: number; body: unknown } | null = null;

Deno.serve(async (req) => {
  const cors = corsFor(req, 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'GET') return new Response(JSON.stringify({ error: 'Método no permitido' }), { status: 405, headers: { ...cors, 'Content-Type': 'application/json' } });
  try {
    if (cache && Date.now() - cache.at < 60 * 60 * 1000) {
      return new Response(JSON.stringify(cache.body), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const hasta = new Date();
    const desde = new Date(Date.now() - 20 * 86400000);
    const url = `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04648PD/json/${iso(desde)}/${iso(hasta)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'viaje-espana/1.0' } });
    if (!res.ok) throw new Error('BCRP HTTP ' + res.status);
    const data = await res.json();
    const periods = (data?.periods ?? []) as { name: string; values: string[] }[];
    const valid = periods
      .map((p) => ({ fecha: parsePeriod(p.name), valor: Number(String(p.values?.[0] ?? '').replace(',', '.')) }))
      .filter((p) => p.fecha && Number.isFinite(p.valor) && p.valor > 0);
    const last = valid[valid.length - 1];
    if (!last) throw new Error('Sin datos recientes del BCRP');
    const body = {
      pen_por_eur: last.valor,
      fecha: last.fecha,
      fuente: 'BCRP · TC Euro (S/ por €) venta',
      actualizado: new Date().toISOString(),
    };
    cache = { at: Date.now(), body };
    return new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('tipo-cambio', e);
    return new Response(JSON.stringify({ error: 'No se pudo obtener el tipo de cambio' }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
