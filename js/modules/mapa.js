// Ruta del día: lista de paradas con botones que abren directamente Google Maps
// (sin mapa incrustado ni widgets).
import { get as getSetting } from '../settings.js';
import { h, icon, fmtDate, fmtDateLong, todayISO } from '../ui.js';
import { list as storeList } from '../store.js';
import { openExternal, directionsUrl, routeUrl } from '../platform.js';
import { section, empty, chips } from './common.js';
import { planSeg } from './common.js';
import { openDay, create as addActividad } from './itinerario.js';

export const meta = { key: 'mapa', label: 'Mapa', icon: 'mapa' };

let dia = '';

export function title() {
  return 'Plan';
}

export function subtitle() {
  return 'Abre Google Maps con tus paradas';
}

function stopsOf(fecha) {
  return storeList('itinerario')
    .filter((i) => i.fecha === fecha && (i.lugar || i.direccion || (Number.isFinite(i.lat) && Number.isFinite(i.lng))))
    .sort((a, b) => (a.hora || '99:99').localeCompare(b.hora || '99:99'));
}

const placeOf = (it) => ({ nombre: it.lugar, direccion: it.direccion, lat: it.lat, lng: it.lng });

export function render() {
  const frag = h('div', {});
  frag.append(planSeg('mapa'));
  const fechas = [...new Set(storeList('itinerario').map((i) => i.fecha).filter(Boolean))].sort();
  if (!fechas.length) {
    frag.append(empty('mapa', 'Cuando añadas actividades con lugar, aquí tendrás la ruta de cada día para abrirla en Google Maps.', 'Añadir actividad', () => addActividad()));
    return frag;
  }
  const hoy = todayISO();
  if (!dia || !fechas.includes(dia)) dia = fechas.includes(hoy) ? hoy : fechas.find((f) => f > hoy) || fechas[0];

  frag.append(
    chips(
      fechas.map((f, i) => ({ value: f, label: 'Día ' + (i + 1) })).filter((c) => getSetting('showPastDays') || c.value >= hoy || c.value === dia),
      dia,
      (v) => {
        dia = v;
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      },
      { className: 'chips--scroll' }
    )
  );

  const stops = stopsOf(dia);
  const km = '';
  frag.append(
    h(
      'div',
      { class: 'route-card' },
      h('small', {}, fmtDateLong(dia)),
      h('b', {}, stops.length ? stops.length + (stops.length === 1 ? ' parada' : ' paradas') + km : 'Sin paradas con lugar'),
      stops.length
        ? h('button', { class: 'btn btn--block route-card__btn', type: 'button', onClick: () => openExternal(routeUrl(stops.map(placeOf))) }, icon('navegar', { size: 18, strokeWidth: 2 }), 'Abrir ruta en Google Maps')
        : null,
      h('p', {}, 'Se abre directamente la app Google Maps, con las paradas ya puestas.')
    )
  );

  if (stops.length) {
    frag.append(
      section(
        'Paradas del día',
        h(
          'div',
          { class: 'list' },
          ...stops.map((it, i) =>
            h(
              'div',
              { class: 'stop' },
              h('span', { class: 'stop__n' }, String(i + 1)),
              h('div', { class: 'stop__txt', role: 'button', tabindex: '0', onClick: () => openDay(it.fecha) }, h('b', {}, it.titulo), h('small', {}, [it.hora, it.lugar].filter(Boolean).join(' · '))),
              h('button', { class: 'btn btn--small', type: 'button', 'aria-label': 'Cómo llegar a ' + (it.lugar || it.titulo), onClick: () => openExternal(directionsUrl(placeOf(it))) }, icon('navegar', { size: 16, strokeWidth: 2 }), 'Ir')
            )
          )
        ),
        'Toca Ir en cualquier lugar, hospedaje o reserva para abrir Google Maps con esa dirección.'
      )
    );
  }
  return frag;
}
