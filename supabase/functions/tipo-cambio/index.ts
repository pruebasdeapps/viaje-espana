// Supabase Edge Function: tipo de cambio oficial Sol peruano por Euro.
// Fuente: Banco Central de Reserva del Perú (BCRPData), serie PD04648PD
// «TC Euro (S/ por Euro) - Venta». Se publica en días hábiles; se devuelve el último dato.
//
// Despliegue:  supabase functions deploy tipo-cambio --no-verify-jwt
// (es un dato público, no necesita sesión)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-device-token',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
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
    return new Response(JSON.stringify({ error: String((e as Error)?.message ?? e) }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
