// Aerolíneas: enlace oficial para hacer el check-in y cuándo se abre.
// Los enlaces llevan a la página oficial de check-in; allí se escribe el código de reserva.
export const AEROLINEAS = {
  Vueling: { checkin: 'https://tickets.vueling.com/checkin', horasAntes: 24, nota: 'Abre 24 h antes (antes si elegiste asiento)', prefijos: ['VY'] },
  easyJet: { checkin: 'https://www.easyjet.com/es/ayuda/reserva-y-facturacion/check-in', horasAntes: 720, nota: 'Abre 30 días antes y cierra 2 h antes', prefijos: ['U2', 'EJU', 'EZY'] },
  Ryanair: { checkin: 'https://www.ryanair.com/es/es/check-in', horasAntes: 72, nota: 'Abre 72 h antes (24 h según tarifa) y cierra 2 h antes. El pase va en su app', prefijos: ['FR', 'RYR'] },
  LATAM: { checkin: 'https://www.latamairlines.com/es/es', horasAntes: 48, nota: 'Abre 48 h antes y cierra 2 h antes. En latam.com, «Mis viajes»', prefijos: ['LA'] },
  'Air Europa': { checkin: 'https://www.aireuropa.com/es/es/aea/gestiona-tu-reserva/check-in-online.html', prefijos: ['UX'] },
};
// Logotipo (guardado en la app, se ve sin conexión) y color de cada aerolínea
export const ESTILO_AEROLINEA = {
  Vueling: { bg: '#FFFFFF', fg: '#1b1b1b', code: 'VY', logo: './img/aerolineas/vueling.png' },
  easyJet: { bg: '#FF6600', fg: '#ffffff', code: 'U2', logo: './img/aerolineas/easyjet.png' },
  Ryanair: { bg: '#FFFFFF', fg: '#073590', code: 'FR', logo: './img/aerolineas/ryanair.png' },
  'Air Europa': { bg: '#0B3C7A', fg: '#ffffff', code: 'UX' },
  LATAM: { bg: '#FFFFFF', fg: '#1B0088', code: 'LA', logo: './img/aerolineas/latam.png' },
};
export const NOMBRES_AEROLINEA = [...Object.keys(AEROLINEAS), 'Otra'];

export function aerolineaDe(d) {
  if (d.aerolinea && d.aerolinea !== 'Otra') return d.aerolinea;
  const code = String(d.vuelo || '').toUpperCase().replace(/\s+/g, '');
  for (const [n, a] of Object.entries(AEROLINEAS)) if (a.prefijos.some((p) => code.startsWith(p))) return n;
  return '';
}

export function checkinUrl(d) {
  if (d.url_checkin) return d.url_checkin;
  const a = AEROLINEAS[aerolineaDe(d)];
  return a ? a.checkin : '';
}

// Fecha/hora (ISO local) en que se abre el check-in, o null
export function checkinAbre(d) {
  const a = AEROLINEAS[aerolineaDe(d)];
  if (!a || !a.horasAntes || !d.fecha) return null;
  const [y, m, dd] = d.fecha.split('-').map(Number);
  const [hh, mm] = (d.hora || '12:00').split(':').map(Number);
  return new Date(y, m - 1, dd, hh, mm - a.horasAntes * 60);
}

export function checkinTexto(d) {
  const abre = checkinAbre(d);
  const a = AEROLINEAS[aerolineaDe(d)];
  if (!abre) return a && a.nota ? a.nota : '';
  const ahora = new Date();
  const f = abre.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) + (abre.getHours() || abre.getMinutes() ? ' ' + String(abre.getHours()).padStart(2, '0') + ':' + String(abre.getMinutes()).padStart(2, '0') : '');
  return abre <= ahora ? 'Check-in abierto' : 'Check-in abre el ' + f;
}

export function pasajerosDe(d) {
  return String(d.pasajeros || '')
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ¿Este documento es para esta persona? Entradas: asignadas a ella o de grupo («Todos»).
// Billetes con lista de pasajeros: solo si va en ella.
export function esDe(d, persona) {
  if (!persona) return false;
  if (d.asignado === persona || d.asignado === 'Todos') return true;
  const pax = pasajerosDe(d);
  if (pax.length) return pax.includes(persona);
  return !d.asignado && d.tipo !== 'Entrada';
}
