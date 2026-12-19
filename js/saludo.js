// Cabecera de Inicio: saludo según la hora + mensaje del momento (ciudad, plan del día, recordatorios)
import { list as storeList } from './store.js';
import { get as getSetting } from './settings.js';
import { cityForDay } from './weather.js';
import { todayISO, fmtDateLong } from './ui.js';

const CHICAS = ['claudia', 'marcela', 'leonor'];
function bienvenida() {
  const p = String(getSetting('currentPerson') || '').toLowerCase();
  return CHICAS.includes(p) ? 'Bienvenida' : p ? 'Bienvenido' : 'Bienvenidos';
}

const mins = (t) => {
  if (!t) return null;
  const [a, b] = String(t).split(':').map(Number);
  return (a || 0) * 60 + (b || 0);
};
const addDays = (iso, n) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export function saludoHora(hr = new Date().getHours()) {
  return hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 20 ? 'Buenas tardes' : 'Buenas noches';
}

const RECORDATORIOS = [
  'Lleva agua y el cargador del móvil',
  'Calzado cómodo: hoy se camina mucho',
  'Seguro y entradas a mano en la Cartera',
  'Guarda una copia de las entradas en la Cartera',
  'Cuidado con los bolsillos en sitios con mucha gente',
  'Apunta los gastos al momento, así no se olvidan',
];
const rot = (hoy) => RECORDATORIOS[Math.floor(new Date(hoy + 'T12:00:00').getTime() / 86400000) % RECORDATORIOS.length];

// Devuelve el mensaje del momento o '' si no hay nada que decir
export function mensajeMomento(now = new Date()) {
  const hoy = todayISO();
  const hr = now.getHours();
  const nowMin = hr * 60 + now.getMinutes();
  const it = storeList('itinerario').filter((i) => i.fecha);
  const fechas = it.map((i) => i.fecha).sort();
  const ini = getSetting('tripStart') || fechas[0];
  const fin = getSetting('tripEnd') || fechas[fechas.length - 1] || ini;
  if (!ini || hoy < ini || (fin && hoy > fin)) return '';

  const deHoy = it.filter((i) => i.fecha === hoy).sort((a, b) => (mins(a.hora) ?? 9999) - (mins(b.hora) ?? 9999));
  const manana = it.filter((i) => i.fecha === addDays(hoy, 1)).sort((a, b) => (mins(a.hora) ?? 9999) - (mins(b.hora) ?? 9999));
  const ciudad = cityForDay(hoy);
  const ayer = cityForDay(addDays(hoy, -1));
  const docs = storeList('documentos');
  const transporte = docs.find((d) => d.fecha === hoy && (d.tipo === 'Vuelo' || d.tipo === 'Tren' || d.tipo === 'Bus'));
  const entradas = docs.filter((d) => d.fecha === hoy && d.tipo === 'Entrada').length;

  // Noche: mirar a mañana
  if (hr < 6 && deHoy[0]) return 'Hoy toca ' + deHoy[0].titulo + (deHoy[0].hora ? ' · ' + deHoy[0].hora : '') + '. A descansar';
  if (hr >= 21 || hr < 6) {
    if (manana[0]) return 'Mañana toca ' + manana[0].titulo + (manana[0].hora ? ' · ' + manana[0].hora : '');
    return hoy === fin ? 'Último día del viaje. Que descanses' : 'A descansar, que mañana hay más';
  }
  // Llegada a una ciudad nueva (primer día del viaje o cambio de ciudad)
  if (ciudad && (hoy === ini || ciudad !== ayer) && hr < 14) {
    return bienvenida() + ' a ' + ciudad + (deHoy[0] ? ' · Hoy toca ' + deHoy[0].titulo : '');
  }
  if (transporte && (mins(transporte.hora) ?? 0) >= nowMin) {
    return (transporte.tipo === 'Vuelo' ? 'Hoy tienes vuelo' : 'Hoy tienes tren') + (transporte.hora ? ' a las ' + transporte.hora : '') + ' · Billete a mano';
  }
  const prox = deHoy.find((i) => !i.hecho && (mins(i.hora) ?? nowMin) >= nowMin - 30);
  if (prox) {
    const base = hr < 13 && deHoy[0] === prox ? 'Hoy toca ' : 'Ahora toca ';
    const extra = entradas && hr < 13 ? ' · Entradas en la Cartera' : prox.hora ? ' · ' + prox.hora : '';
    return base + prox.titulo + extra;
  }
  if (hoy === fin) return 'Último día' + (ciudad ? ' en ' + ciudad : '') + ': disfrútalo';
  if (manana[0]) return 'Mañana toca ' + manana[0].titulo;
  return rot(hoy);
}

export function titulo() {
  const p = getSetting('currentPerson');
  const s = saludoHora();
  return p ? s + ', ' + p : s;
}

export function subtitulo() {
  const m = mensajeMomento();
  if (m) return m;
  const d = fmtDateLong(todayISO());
  return d.charAt(0).toUpperCase() + d.slice(1);
}
