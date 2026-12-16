// Tipo de cambio oficial Sol peruano (PEN) por Euro, actualizado a diario dentro de la app.
// Orden de fuentes: función «tipo-cambio» en Supabase (BCRP oficial) → BCRP directo →
// open.er-api.com (referencial). Se guarda en el móvil para funcionar sin conexión.
import { CONFIG, SYNC_ENABLED } from './config.js';
import { h, todayISO, fmtMoney } from './ui.js';
import { all as settingsAll, setRate } from './settings.js';

const KEY = 'viaje.fx.pen';
const listeners = new Set();
let current = read();
let loading = null;

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (_) {
    return null;
  }
}

export function penRate() {
  return current;
}

export function onFx(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const MESES = { jan: '01', ene: '01', feb: '02', mar: '03', apr: '04', abr: '04', may: '05', jun: '06', jul: '07', aug: '08', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dec: '12', dic: '12' };

async function fromFunction() {
  if (!SYNC_ENABLED) throw new Error('sin supabase');
  const res = await fetch(CONFIG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/tipo-cambio', {
    headers: { apikey: CONFIG.supabaseAnonKey, Authorization: 'Bearer ' + CONFIG.supabaseAnonKey },
  });
  if (!res.ok) throw new Error('función ' + res.status);
  const j = await res.json();
  if (!(j.pen_por_eur > 0)) throw new Error('sin dato');
  return { rate: j.pen_por_eur, fecha: j.fecha, fuente: j.fuente || 'BCRP', oficial: true };
}

async function fromBcrp() {
  const d = new Date();
  const iso = (x) => x.toISOString().slice(0, 10);
  const url = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04648PD/json/' + iso(new Date(d - 20 * 864e5)) + '/' + iso(d);
  const res = await fetch(url);
  if (!res.ok) throw new Error('bcrp ' + res.status);
  const j = await res.json();
  const ok = (j.periods || [])
    .map((p) => {
      const m = String(p.name).match(/^(\d{1,2})\.([A-Za-z]{3})\.(\d{2})$/);
      const mm = m && MESES[m[2].toLowerCase()];
      return { fecha: mm ? '20' + m[3] + '-' + mm + '-' + m[1].padStart(2, '0') : null, v: Number(String((p.values || [])[0]).replace(',', '.')) };
    })
    .filter((p) => p.fecha && p.v > 0);
  const last = ok[ok.length - 1];
  if (!last) throw new Error('bcrp sin datos');
  return { rate: last.v, fecha: last.fecha, fuente: 'BCRP · TC Euro (S/ por €) venta', oficial: true };
}

async function fromOpenEr() {
  const res = await fetch('https://open.er-api.com/v6/latest/EUR');
  if (!res.ok) throw new Error('er ' + res.status);
  const j = await res.json();
  const v = j.rates && j.rates.PEN;
  if (!(v > 0)) throw new Error('er sin PEN');
  const fecha = j.time_last_update_unix ? new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10) : todayISO();
  return { rate: Math.round(v * 1000) / 1000, fecha, fuente: 'Referencial (open.er-api.com)', oficial: false };
}

// Actualiza una vez al día (o si se fuerza). Devuelve el dato vigente.
export function refreshFx({ force = false } = {}) {
  if (!force && current && current.checked === todayISO()) return Promise.resolve(current);
  if (!navigator.onLine) return Promise.resolve(current);
  if (loading) return loading;
  loading = (async () => {
    for (const src of [fromFunction, fromBcrp, fromOpenEr]) {
      try {
        const r = await src();
        current = { ...r, checked: todayISO() };
        try {
          localStorage.setItem(KEY, JSON.stringify(current));
        } catch (_) {
          /* noop */
        }
        // Las tasas de la app son «1 EUR = X moneda»: así los gastos en soles también se convierten.
        const rates = settingsAll().rates || {};
        const eurBase = rates.EUR || 1;
        if (Math.abs((rates.PEN || 0) - r.rate * eurBase) > 0.0005) setRate('PEN', Math.round(r.rate * eurBase * 1000) / 1000);
        for (const fn of listeners) fn(current);
        return current;
      } catch (_) {
        /* siguiente fuente */
      }
    }
    return current;
  })().finally(() => (loading = null));
  return loading;
}

const fmtPen = (n) => 'S/ ' + new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

function fmtFecha(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

// Convierte un importe de la moneda base a soles.
export function toPen(amountBase) {
  if (!current) return null;
  const s = settingsAll();
  const base = s.currency || 'EUR';
  const rates = s.rates || {};
  const eur = base === 'EUR' ? amountBase : amountBase * ((rates.EUR || 1) / (rates[base] || 1));
  return eur * current.rate;
}

// Nota en letra pequeña para cualquier total en euros.
export function penNote(amountBase, { verb = 'Se han gastado' } = {}) {
  const pen = toPen(Number(amountBase) || 0);
  if (pen == null) return h('div', { class: 'pen-note pen-note--pending' }, 'Tipo de cambio a soles: se actualizará al tener conexión.');
  const hoy = current.fecha === todayISO() || current.checked === todayISO();
  const num = (n, d = 2) => new Intl.NumberFormat('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  return h(
    'div',
    { class: 'pen-note', title: current.fuente + ' · dato del ' + fmtFecha(current.fecha) },
    verb + ' aprox. ' + num(pen) + ' soles. Tipo de cambio ' + (hoy ? 'hoy' : 'del ' + fmtFecha(current.fecha)) + ': ' + num(current.rate, 3) + ' soles por 1 euro' + (current.oficial ? ' (BCRP, ' + fmtFecha(current.fecha) + ').' : ' (referencial).')
  );
}

export { fmtPen, fmtMoney };
