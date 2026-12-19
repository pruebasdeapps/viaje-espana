// Banner de bienvenida: sale una sola vez, el día en que llegas a una ciudad nueva.
// Las fechas salen del itinerario y los alojamientos, así que si cambias un día, el banner se mueve con él.
import { h, addDaysISO } from './ui.js';
import { cityForDay } from './weather.js';
import { get as getSetting } from './settings.js';
import { list as storeList } from './store.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const FRASES = {
  madrid: { t: '¡Olé! Nos vamos a España', c: ['#c60b1e', '#f1bf00'] },
  toledo: { t: 'Bienvenidas a Toledo, ciudad de tres culturas', c: ['#8a4b0f', '#d08a2e'] },
  roma: { t: 'Benvenute a Roma, andiamo!', c: ['#7a1f2b', '#d9663a'] },
  florencia: { t: 'Benvenute in Toscana!', c: ['#7a2e1d', '#d98b3a'] },
  pisa: { t: 'Benvenute in Toscana!', c: ['#7a2e1d', '#d98b3a'] },
  paris: { t: 'Ooh là là, bienvenues à Paris !', c: ['#1d2f7a', '#e0457b'] },
  barcelona: { t: 'Bienvenidas a Barcelona: os espera la Sagrada Familia', c: ['#0f5d8c', '#f0a030'] },
  granada: { t: 'Bienvenidas a la tierra de Andalucía y a la Alhambra', c: ['#7a1f1f', '#c9822b'] },
};
const VUELTA = { t: (c) => 'De vuelta en ' + c, c: ['#2f5bff', '#5b7cff'] };

const NOMBRE = { madrid: 'Madrid', toledo: 'Toledo', roma: 'Roma', florencia: 'Florencia', pisa: 'Pisa', paris: 'París', barcelona: 'Barcelona', granada: 'Granada' };

// Excursión de un día (Toledo, Pisa, Florencia…): ciudad con frase propia que sale en el plan de hoy y no es donde dormís.
function excursionDe(hoy, ciudad) {
  const texto = norm(storeList('itinerario').filter((i) => i.fecha === hoy).map((i) => (i.titulo || '') + ' ' + (i.lugar || '') + ' ' + (i.ciudad || '')).join(' '));
  for (const k of Object.keys(FRASES)) if (k !== norm(ciudad) && new RegExp('\\b' + k + '\\b').test(texto)) return NOMBRE[k];
  return null;
}

// Devuelve { ciudad, texto, colores, clave } si hoy toca banner, o null.
export function bannerDeHoy(hoy, tripStart, tripEnd) {
  if (!tripStart || hoy < tripStart || (tripEnd && hoy >= tripEnd)) return null;
  const yo = getSetting('currentPerson');
  if (yo === 'Sebastian') return null;
  let ciudad = hoy === tripStart ? 'Madrid' : cityForDay(hoy);
  if (!ciudad) return null;
  const ayer = hoy === tripStart ? null : cityForDay(addDaysISO(hoy, -1)) || (addDaysISO(hoy, -1) === tripStart ? 'Madrid' : null);
  if (ayer && norm(ayer) === norm(ciudad)) {
    const exc = excursionDe(hoy, ciudad);
    if (!exc) return null;
    const f = FRASES[norm(exc)];
    return { ciudad: exc, texto: f.t, colores: f.c, clave: 'viaje.bienv.' + hoy + '.' + norm(exc) };
  }
  // ¿Ya estuvo antes en esta ciudad durante el viaje? Entonces es una vuelta.
  let vuelta = false;
  for (let d = tripStart; d < hoy; d = addDaysISO(d, 1)) {
    const c = d === tripStart ? 'Madrid' : cityForDay(d);
    if (c && norm(c) === norm(ciudad)) { vuelta = true; break; }
  }
  const f = FRASES[norm(ciudad)] || { t: 'Bienvenidas a ' + ciudad, c: ['#2f5bff', '#8b5cf6'] };
  const base = vuelta ? VUELTA : f;
  return { ciudad, texto: vuelta ? VUELTA.t(ciudad) : f.t, colores: base.c, clave: 'viaje.bienv.' + hoy + '.' + norm(ciudad) };
}

let activo = null;

export function mostrarBienvenida(info) {
  if (!info || activo) return;
  try { if (localStorage.getItem(info.clave)) return; localStorage.setItem(info.clave, '1'); } catch { /* sin almacenamiento: se muestra igual */ }
  const quitar = () => {
    if (!activo) return;
    const el = activo;
    activo = null;
    el.classList.remove('bienv--on');
    setTimeout(() => el.remove(), 500);
  };
  const el = h('button', { class: 'bienv', type: 'button', 'aria-label': info.texto + '. Cerrar', style: `--b1:${info.colores[0]};--b2:${info.colores[1]}`, onClick: quitar }, h('span', { class: 'bienv__t' }, info.texto));
  activo = el;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('bienv--on')));
  setTimeout(quitar, 6500);
}
