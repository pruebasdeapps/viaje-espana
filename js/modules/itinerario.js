import { grupoPlegable, abrirGrupo } from '../plegable.js';
import { h, openForm, openSheet, closeSheet, fmtDateLong, confirmDialog, fmtMoney, todayISO, toast, attachContextMenu } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { get as getSetting, set as setSetting } from '../settings.js';
import { directionsUrl, mapUrl, openExternal } from '../platform.js';
import { empty, placeActions, checkEl } from './common.js';
import { planSeg } from './common.js';
import { icon } from '../ui.js';
import { forecast, coordsForCity, cityForDay, origenDelDia } from '../weather.js';
import { wxIcon } from '../wxicons.js';

export const meta = { key: 'itinerario', label: 'Itinerario', icon: 'calendario' };

const CATEGORIAS = ['Vuelo', 'Traslado', 'Hotel', 'Cultura', 'Comida', 'Paseo', 'Compras', 'Playa', 'Otro'];
const PAISES = ['España', 'Italia', 'Francia', 'Portugal', 'Reino Unido', 'Alemania', 'Otro'];
const CAT_STYLE = {
  Vuelo: ['avion', 'sea'],
  Traslado: ['tren', 'teal'],
  Hotel: ['casa', 'plum'],
  Cultura: ['museo', 'coral'],
  Comida: ['cubiertos', 'sun'],
  Paseo: ['paseo', 'olive'],
  Compras: ['bolsa', 'rose'],
  Playa: ['ola', 'teal'],
  Otro: ['info', 'gray'],
};

let paisFilter = 'Todos';
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

function styleFor(cat) {
  const [iconName, iconColor] = CAT_STYLE[cat] || CAT_STYLE.Otro;
  return { iconName, iconColor };
}

// Cada día se agrupa por la ciudad donde se duerme; el día de un vuelo cuenta
// donde se llega, salvo vuelos de tarde-noche (cuenta donde se sale).
let CIUDAD_DIA = new Map();

function ciudadDeUnDia(f) {
  const hosp = storeList('hospedajes').filter((x) => x.fecha_in && x.fecha_out && x.fecha_in <= f && x.fecha_out >= f);
  if (!hosp.length) return null;
  if (hosp.length === 1) return hosp[0].ciudad || null;
  const sale = hosp.reduce((a, b) => (a.fecha_out <= b.fecha_out ? a : b));
  const llega = hosp.reduce((a, b) => (a.fecha_in >= b.fecha_in ? a : b));
  const vuelo = storeList('documentos').find((d) => d.tipo === 'Vuelo' && d.fecha === f && d.hora);
  return (vuelo && vuelo.hora >= '18:00' ? sale.ciudad : llega.ciudad) || null;
}

function prepararCiudades() {
  const fechas = [...new Set(storeList('itinerario').map((i) => i.fecha).filter(Boolean))].sort();
  const m = new Map();
  for (const f of fechas) m.set(f, ciudadDeUnDia(f));
  // Días sin alojamiento (llegada/salida del viaje): la ciudad del día más cercano.
  fechas.forEach((f, i) => {
    if (m.get(f)) return;
    let c = null;
    for (let j = i + 1; j < fechas.length && !c; j++) c = m.get(fechas[j]);
    if (!c) c = origenDelDia(f); // último día, sin alojamiento: donde sale el traslado (Madrid → Lima)
    for (let j = i - 1; j >= 0 && !c; j--) c = m.get(fechas[j]);
    m.set(f, c);
  });
  CIUDAD_DIA = m;
}

function countryOf(it) {
  return it.pais || CIUDAD_DIA.get(it.fecha) || 'Sin ciudad';
}

// Siempre plegado al abrir la app: lo que se despliega solo dura mientras la usas.
const diasAbiertos = new Set();

function isExpanded(fecha) {
  return diasAbiertos.has(fecha);
}

function setExpanded(fecha, open) {
  if (open) diasAbiertos.add(fecha);
  else diasAbiertos.delete(fecha);
}

const FIELDS = [
  { name: 'fecha', label: 'Fecha', type: 'date', required: true, section: 'Cuándo' },
  { name: 'hora', label: 'Hora', type: 'time', section: 'Cuándo' },
  { name: 'duracion', label: 'Duración', placeholder: 'Ej.: 1,5 h', section: 'Cuándo' },
  { name: 'titulo', label: 'Actividad', required: true, section: 'Qué' },
  { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS, section: 'Qué' },
  { name: 'pais', label: 'País', type: 'combobox', options: PAISES, section: 'Qué' },
  { name: 'lugar', label: 'Lugar', section: 'Dónde' },
  { name: 'direccion', label: 'Dirección', section: 'Dónde' },
  { name: 'lat', label: 'Latitud', section: 'Dónde' },
  { name: 'lng', label: 'Longitud', section: 'Dónde' },
  { name: 'costo', label: 'Costo (EUR)', type: 'number', section: 'Detalles' },
  { name: 'nota', label: 'Notas', type: 'textarea', section: 'Detalles' },
  { name: 'hecho', label: 'Terminado', type: 'checkbox', section: 'Detalles' },
  { name: 'id', type: 'hidden' },
];

export function create(fecha) {
  openForm({
    title: 'Nueva actividad',
    values: { fecha: typeof fecha === 'string' ? fecha : todayISO() },
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('itinerario', data);
      toast('Actividad guardada', 'success');
    },
  });
}

function edit(item) {
  openForm({
    title: 'Editar actividad',
    values: item,
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('itinerario', data);
      toast('Actividad guardada', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

// Ficha del plan: primero se ven los detalles; «Editar» está dentro.
export function verPlan(it) {
  const st = styleFor(it.categoria);
  const place = { nombre: it.lugar, direccion: it.direccion, lat: it.lat, lng: it.lng };
  const hayMapa = !!(it.lugar || it.direccion || (it.lat && it.lng));
  if (!CIUDAD_DIA.size) prepararCiudades();
  const ciudad = CIUDAD_DIA.get(it.fecha) || cityForDay(it.fecha);
  const dato = (ic, k, v) => (v ? h('div', { class: 'plan__dato' }, h('span', { class: 'plan__ic' }, icon(ic, { size: 18, strokeWidth: 2 })), h('span', { class: 'plan__tx' }, h('small', {}, k), h('b', {}, v))) : null);
  let hecho = !!it.hecho;
  const estado = h('button', { class: 'btn btn--block', type: 'button' });
  const pintarEstado = () => {
    estado.replaceChildren(icon(hecho ? 'refrescar' : 'check', { size: 18, strokeWidth: 2.2 }), hecho ? 'Marcar como pendiente' : 'Marcar como terminado');
    chip.hidden = !hecho;
  };
  const chip = h('span', { class: 'plan__chip plan__chip--ok' }, 'Terminado');
  estado.addEventListener('click', async () => {
    hecho = !hecho;
    pintarEstado();
    await save('itinerario', { id: it.id, hecho });
  });
  pintarEstado();
  const abrirEditar = () => {
    closeSheet();
    setTimeout(() => edit(storeList('itinerario').find((x) => x.id === it.id) || it), 30);
  };
  const datos = [
    dato('calendario', 'Día', it.fecha ? cap(fmtDateLong(it.fecha)) : ''),
    dato('reloj', 'Hora', [it.hora, it.duracion ? 'duración ' + it.duracion : ''].filter(Boolean).join(' · ')),
    dato('ubicacion', 'Lugar', it.lugar && it.lugar !== it.titulo ? it.lugar : ''),
    dato('mapa', 'Dirección', it.direccion),
    dato('casa', 'Ciudad', [ciudad, it.pais && it.pais !== ciudad ? it.pais : ''].filter(Boolean).join(', ')),
    dato('euro', 'Costo', it.costo ? fmtMoney(it.costo) : ''),
  ].filter(Boolean);
  openSheet({
    title: 'Plan',
    trailing: h('button', { class: 'nav-btn plan__editar', type: 'button', onClick: abrirEditar }, icon('lapiz', { size: 16, strokeWidth: 2.2 }), 'Editar'),
    body: h(
      'div',
      { class: 'plan' },
      h('div', { class: 'plan__cab' }, h('span', { class: 'plan__gran row__icon--' + st.iconColor }, icon(st.iconName, { size: 28, strokeWidth: 1.9 })), h('div', {}, h('h2', {}, it.titulo || 'Actividad'), h('div', { class: 'plan__chips' }, it.categoria ? h('span', { class: 'plan__chip' }, it.categoria) : null, chip))),
      h('div', { class: 'plan__datos' }, ...datos),
      it.nota ? h('div', { class: 'plan__nota' }, h('small', {}, 'Notas'), h('p', {}, it.nota)) : null,
      hayMapa
        ? h(
            'div',
            { class: 'plan__acc' },
            h('button', { class: 'btn btn--primary', type: 'button', onClick: () => openExternal(directionsUrl(place)) }, icon('navegar', { size: 18, strokeWidth: 2 }), 'Cómo llegar'),
            h('button', { class: 'btn', type: 'button', onClick: () => openExternal(mapUrl(place)) }, icon('mapa', { size: 18, strokeWidth: 2 }), 'Ver mapa')
          )
        : null,
      estado
    ),
  });
}

async function removeItem(it) {
  if (await confirmDialog('¿Eliminar «' + it.titulo + '»?', { title: 'Eliminar actividad' })) {
    await remove(it.id);
    toast('Eliminada', 'success');
    return true;
  }
  return false;
}

export function primaryAction() {
  return { icon: 'plus', label: 'Añadir actividad', onClick: create };
}

let scrollToDay = null;

export function openDay(fecha) {
  if (fecha) {
    setExpanded(fecha, true);
    const it0 = storeList('itinerario').find((x) => x.fecha === fecha);
    prepararCiudades();
    if (it0) abrirGrupo('it:' + countryOf(it0));
    scrollToDay = fecha;
    if (fecha < todayISO() && !getSetting('showPastDays')) setSetting('showPastDays', true);
  }
  if ((location.hash || '').startsWith('#/itinerario')) refresh();
  else location.hash = '#/itinerario';
}

function activityRow(it) {
  const st = styleFor(it.categoria);
  const place = { nombre: it.lugar, direccion: it.direccion, lat: it.lat, lng: it.lng };
  const sub = [it.duracion ? 'Visita: ' + it.duracion : '', it.lugar, it.costo ? fmtMoney(it.costo) : ''].filter(Boolean).join(' · ');
  const r = h(
    'div',
    {
      class: 'act' + (it.hecho ? ' act--done' : ''),
      role: 'button',
      tabindex: '0',
      onClick: (e) => {
        if (e.target.closest('button')) return;
        verPlan(it);
      },
      onKeydown: (e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) verPlan(it);
      },
    },
    h('span', { class: 'act__time' }, it.hora || '—'),
    h('span', { class: 'act__rail' }, h('span', { class: 'act__dot act__dot--' + st.iconColor }, icon(st.iconName, { size: 14, strokeWidth: 2.2 }))),
    h(
      'div',
      { class: 'act__main' },
      h('div', { class: 'act__title' }, it.titulo),
      sub ? h('div', { class: 'act__sub' }, sub) : null,
      it.nota ? h('div', { class: 'act__note' }, it.nota) : null
    ),
    h(
      'span',
      { class: 'act__tools' },
      checkEl(it.hecho, (v) => save('itinerario', { ...it, hecho: v }), it.hecho ? 'Marcar como pendiente' : 'Marcar como hecha')
    )
  );
  attachContextMenu(r, () =>
    placeActions(place, {
      calendarItem: it,
      extra: [
        { icon: 'check', label: it.hecho ? 'Marcar como pendiente' : 'Marcar como terminada', onClick: () => save('itinerario', { ...it, hecho: !it.hecho }) },
        { icon: 'lapiz', label: 'Editar', onClick: () => edit(it) },
        { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(it) },
      ],
    }),
    { button: false }
  );
  return r;
}

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function dayParts(fecha) {
  const d = new Date(fecha + 'T00:00:00');
  if (isNaN(d)) return { num: '?', wd: fecha, mon: '' };
  return {
    num: d.getDate(),
    wd: d.toLocaleDateString('es-ES', { weekday: 'long' }),
    wdShort: d.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', ''),
    mon: d.toLocaleDateString('es-ES', { month: 'long' }),
  };
}

function dayBlock(fecha, listItems) {
  const hoy = todayISO();
  const items = [...listItems].sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
  const doneCount = items.filter((i) => i.hecho).length;
  const open = isExpanded(fecha);
  const p = dayParts(fecha);

  const body = h(
    'div',
    { class: 'day-body' },
    h('div', { class: 'acts' }, ...items.map(activityRow)),
    fecha !== 'Sin fecha'
      ? h('button', { class: 'day-add', type: 'button', onClick: () => create(fecha) }, icon('plus', { size: 16, strokeWidth: 2.4 }), 'Añadir')
      : null
  );
  if (open) body.classList.add('day-body--open');

  const wx = h('span', { class: 'day-head__wx' });
  const c = coordsForCity(CIUDAD_DIA.get(fecha) || cityForDay(fecha));
  if (c) {
    forecast(c.lat, c.lng, fecha)
      .then((w) => {
        if (w) wx.replaceChildren(wxIcon(w.kind, 20), h('span', {}, Math.round(w.tmax) + '°'));
      })
      .catch(() => {});
  }
  const city = CIUDAD_DIA.get(fecha) || cityForDay(fecha);

  const head = h(
    'button',
    { class: 'day-head' + (open ? ' day-head--open' : ''), type: 'button', 'aria-expanded': open ? 'true' : 'false' },
    h('span', { class: 'day-head__num' + (fecha === hoy ? ' day-head__num--today' : '') }, h('b', {}, String(p.num)), h('small', {}, p.wdShort || '')),
    h(
      'span',
      { class: 'day-head__info' },
      h('span', { class: 'day-head__date' }, fecha === hoy ? 'Hoy · ' + p.num + ' de ' + p.mon : cap(p.wd)),
      h('span', { class: 'day-head__meta' }, city || '')
    ),
    wx,
    h('span', { class: 'day-head__cnt' + (items.length && doneCount === items.length ? ' day-head__cnt--done' : '') }, doneCount + '/' + items.length),
    h('span', { class: 'day-head__chev' }, icon('chevronD', { size: 18, strokeWidth: 2.4 }))
  );
  head.addEventListener('click', () => {
    const nowOpen = body.classList.toggle('day-body--open');
    head.classList.toggle('day-head--open', nowOpen);
    head.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
    setExpanded(fecha, nowOpen);
  });
  return h('div', { class: 'day', id: 'day-' + fecha }, head, body);
}

function groupByPais(items) {
  const byPais = new Map();
  for (const it of items) {
    const pais = countryOf(it);
    if (!byPais.has(pais)) byPais.set(pais, new Map());
    const byFecha = byPais.get(pais);
    const f = it.fecha || 'Sin fecha';
    if (!byFecha.has(f)) byFecha.set(f, []);
    byFecha.get(f).push(it);
  }
  return byPais;
}

function paisOrder(byPais) {
  const primero = (v) => (v instanceof Map ? [...v.keys()].sort()[0] || '9' : v);
  return [...byPais.keys()].sort((a, b) => String(primero(byPais.get(a))).localeCompare(String(primero(byPais.get(b)))) || a.localeCompare(b));
}

function dayStrip(items) {
  const hoy = todayISO();
  const byFecha = new Map();
  for (const it of items) {
    if (!it.fecha) continue;
    if (!byFecha.has(it.fecha)) byFecha.set(it.fecha, []);
    byFecha.get(it.fecha).push(it);
  }
  const fechas = [...byFecha.keys()].sort();
  if (fechas.length < 2) return null;
  const strip = h(
    'div',
    { class: 'daystrip', role: 'group', 'aria-label': 'Días del viaje' },
    ...fechas.map((f) => {
      const p = dayParts(f);
      const list = byFecha.get(f);
      const all = list.every((x) => x.hecho);
      return h(
        'button',
        {
          class: 'daystrip__day' + (f === hoy ? ' daystrip__day--today' : '') + (f < hoy ? ' daystrip__day--past' : '') + (all ? ' daystrip__day--done' : ''),
          type: 'button',
          onClick: () => openDay(f),
        },
        h('small', {}, p.wdShort),
        h('b', {}, String(p.num)),
        h('span', { class: 'daystrip__dots' }, ...list.slice(0, 4).map((x) => h('i', { class: x.hecho ? 'on' : '' })))
      );
    })
  );
  setTimeout(() => {
    const target = strip.querySelector('.daystrip__day--today') || strip.querySelector('.daystrip__day:not(.daystrip__day--past)');
    if (target) strip.scrollLeft = Math.max(0, target.offsetLeft - 16);
  }, 0);
  return strip;
}

function renderPaises(items) {
  prepararCiudades();
  const byPais = groupByPais(items);
  const fragment = h('div', {});
  for (const pais of paisOrder(byPais)) {
    const byFecha = byPais.get(pais);
    const days = [...byFecha.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    let paisDone = 0;
    let paisTotal = 0;
    for (const [, listItems] of days) {
      paisTotal += listItems.length;
      paisDone += listItems.filter((i) => i.hecho).length;
    }
    const blocks = days.map(([fecha, listItems]) => dayBlock(fecha, listItems));
    fragment.append(
      grupoPlegable({ clave: 'it:' + pais, titulo: pais, iconName: 'calendario', extra: paisTotal ? paisDone + '/' + paisTotal + ' hechas' : '', cuenta: days.length + (days.length === 1 ? ' día' : ' días'), abierto: false, hijos: [h('div', { class: 'stack stack--compact' }, ...blocks)] })
    );
  }
  return fragment;
}

export function subtitle() {
  return '';
}

function renderInner() {
  const items = storeList('itinerario');
  if (!items.length) {
    return empty('calendario', 'Aún no hay actividades en el itinerario.', 'Añadir actividad', create);
  }

  const hoy = todayISO();
  const showPast = !!getSetting('showPastDays');
  const isPast = (f) => f && f < hoy;

  prepararCiudades();
  const counts = new Map();
  for (const it of items) counts.set(countryOf(it), (counts.get(countryOf(it)) || 0) + 1);
  if (paisFilter !== 'Todos' && !counts.has(paisFilter)) paisFilter = 'Todos';
  let filtered = paisFilter === 'Todos' ? items : items.filter((it) => countryOf(it) === paisFilter);
  const pastCount = filtered.filter((it) => isPast(it.fecha)).length;
  if (!showPast) filtered = filtered.filter((it) => !isPast(it.fecha));

  const fragment = h('div', {});
  const strip = dayStrip(showPast ? items : items.filter((it) => !isPast(it.fecha)));
  if (strip) fragment.append(strip);
  if (pastCount) {
    fragment.append(
      h(
        'button',
        {
          class: 'btn btn--small past-toggle',
          type: 'button',
          onClick: () => {
            setSetting('showPastDays', !showPast);
            refresh();
          },
        },
        icon('calendario', { size: 16, strokeWidth: 2 }), showPast ? 'Ocultar días anteriores' : 'Ver días anteriores (' + pastCount + ')'
      )
    );
  }

  if (!filtered.length) {
    fragment.append(h('div', { class: 'empty' }, h('p', {}, 'No hay días por mostrar. Toca «Ver días anteriores» para ver los que ya pasaron.')));
    return fragment;
  }
  fragment.append(renderPaises(filtered));

  if (scrollToDay) {
    const target = scrollToDay;
    scrollToDay = null;
    setTimeout(() => {
      const el = document.getElementById('day-' + target);
      if (el) {
        const y = el.getBoundingClientRect().top + window.scrollY - 110;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        el.classList.add('day--flash');
        setTimeout(() => el.classList.remove('day--flash'), 1200);
      }
    }, 60);
  }
  return fragment;
}

export function renderHistory() {
  const hoy = todayISO();
  const past = storeList('itinerario').filter((i) => i.fecha && i.fecha < hoy);
  if (!past.length) return h('div', { class: 'empty' }, h('p', {}, 'Todavía no hay días pasados.'));
  return renderPaises(past);
}

export function title() {
  return 'Plan';
}

export function render() {
  const frag = h('div', {});
  frag.append(planSeg('itinerario'), renderInner());
  return frag;
}
