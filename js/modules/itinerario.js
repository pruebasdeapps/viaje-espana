import { h, openForm, confirmDialog, fmtDate, fmtMoney, todayISO, toast, attachContextMenu } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { get as getSetting, set as setSetting } from '../settings.js';
import { section, row, list, empty, placeActions, checkEl, mapButton, chips, progressRing } from './common.js';
import { planSeg } from './common.js';
import { icon } from '../ui.js';
import { forecast, coordsForCity, cityForDay } from '../weather.js';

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

function countryOf(it) {
  if (it.pais) return it.pais;
  const f = it.fecha || '';
  if (/^2027-02/.test(f)) {
    const d = Number(f.slice(8, 10));
    if (d <= 8) return 'España';
    if (d <= 12) return 'Italia';
    if (d <= 15) return 'Francia';
    return 'España';
  }
  return 'Sin país';
}

function isExpanded(fecha) {
  return (getSetting('expandedDays') || []).includes(fecha);
}

function setExpanded(fecha, open) {
  const set = new Set(getSetting('expandedDays') || []);
  if (open) set.add(fecha);
  else set.delete(fecha);
  setSetting('expandedDays', [...set]);
}

const FIELDS = [
  { name: 'fecha', label: 'Fecha', type: 'date', required: true, section: 'Cuándo' },
  { name: 'hora', label: 'Hora', type: 'time', section: 'Cuándo' },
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
    scrollToDay = fecha;
    if (fecha < todayISO() && !getSetting('showPastDays')) setSetting('showPastDays', true);
  }
  if ((location.hash || '').startsWith('#/itinerario')) refresh();
  else location.hash = '#/itinerario';
}

function activityRow(it) {
  const st = styleFor(it.categoria);
  const place = { nombre: it.lugar, direccion: it.direccion, lat: it.lat, lng: it.lng };
  const sub = [it.lugar, it.costo ? fmtMoney(it.costo) : ''].filter(Boolean).join(' · ');
  const r = h(
    'div',
    {
      class: 'act' + (it.hecho ? ' act--done' : ''),
      role: 'button',
      tabindex: '0',
      onClick: (e) => {
        if (e.target.closest('button')) return;
        edit(it);
      },
      onKeydown: (e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) edit(it);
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
      it.lugar || it.direccion || it.lat ? mapButton(place) : null,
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
  const pct = items.length ? (doneCount / items.length) * 100 : 0;
  const open = isExpanded(fecha) || fecha === hoy;
  const p = dayParts(fecha);

  const body = h(
    'div',
    { class: 'day-body' },
    h('div', { class: 'acts' }, ...items.map(activityRow)),
    fecha !== 'Sin fecha'
      ? h('button', { class: 'day-add', type: 'button', onClick: () => create(fecha) }, icon('plus', { size: 16, strokeWidth: 2.4 }), 'Añadir a este día')
      : null
  );
  if (open) body.classList.add('day-body--open');

  const wx = h('span', { class: 'day-head__wx' });
  const c = coordsForCity(cityForDay(fecha));
  if (c) {
    forecast(c.lat, c.lng, fecha)
      .then((w) => {
        if (w) wx.replaceChildren(icon(w.ico, { size: 16, strokeWidth: 1.9 }), h('span', {}, Math.round(w.tmax) + '°'));
      })
      .catch(() => {});
  }
  const city = cityForDay(fecha);

  const head = h(
    'button',
    { class: 'day-head' + (open ? ' day-head--open' : ''), type: 'button', 'aria-expanded': open ? 'true' : 'false' },
    h('span', { class: 'day-head__num' + (fecha === hoy ? ' day-head__num--today' : '') }, h('b', {}, String(p.num)), h('small', {}, p.wdShort || '')),
    h(
      'span',
      { class: 'day-head__info' },
      h('span', { class: 'day-head__date' }, fecha === hoy ? 'Hoy · ' + p.wd : cap(p.wd) + ' ' + p.num + ' de ' + p.mon),
      h('span', { class: 'day-head__meta' }, [city, items.length + (items.length === 1 ? ' actividad' : ' actividades')].filter(Boolean).join(' · '))
    ),
    wx,
    progressRing(pct, 34),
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
  const order = getSetting('countryOrder') || [];
  return [...byPais.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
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
    { class: 'daystrip', role: 'tablist', 'aria-label': 'Días del viaje' },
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
      section(`${pais} · ${days.length} ${days.length === 1 ? 'día' : 'días'} · ${paisDone}/${paisTotal}`, h('div', { class: 'stack' }, ...blocks))
    );
  }
  return fragment;
}

export function subtitle() {
  const items = storeList('itinerario');
  if (!items.length) return '';
  const dias = new Set(items.map((i) => i.fecha).filter(Boolean)).size;
  return dias + (dias === 1 ? ' día' : ' días') + ' · ' + items.length + ' actividades';
}

function renderInner() {
  const items = storeList('itinerario');
  if (!items.length) {
    return empty('calendario', 'Aún no hay actividades en el itinerario.', 'Añadir actividad', create);
  }

  const hoy = todayISO();
  const showPast = !!getSetting('showPastDays');
  const isPast = (f) => f && f < hoy;

  const doneTotal = items.filter((i) => i.hecho).length;
  const pct = items.length ? Math.round((doneTotal / items.length) * 100) : 0;

  const counts = new Map();
  for (const it of items) counts.set(countryOf(it), (counts.get(countryOf(it)) || 0) + 1);
  const allPaises = paisOrder(new Map([...counts.keys()].map((k) => [k, 1])));
  if (paisFilter !== 'Todos' && !counts.has(paisFilter)) paisFilter = 'Todos';
  let filtered = paisFilter === 'Todos' ? items : items.filter((it) => countryOf(it) === paisFilter);
  const pastCount = filtered.filter((it) => isPast(it.fecha)).length;
  if (!showPast) filtered = filtered.filter((it) => !isPast(it.fecha));

  const fragment = h('div', {});
  fragment.append(
    h(
      'div',
      { class: 'progress card' },
      h('div', { class: 'progress__top' }, h('strong', {}, 'Progreso del viaje'), h('span', { class: 'progress__pct' }, pct + '%')),
      h('div', { class: 'progress__bar' }, h('span', { style: { width: pct + '%' } })),
      h('span', { class: 'progress__label' }, `${doneTotal} de ${items.length} actividades completadas`)
    )
  );
  const strip = dayStrip(showPast ? items : items.filter((it) => !isPast(it.fecha)));
  if (strip) fragment.append(strip);
  fragment.append(
    chips(
      [{ value: 'Todos', label: 'Todos', count: items.length }, ...allPaises.map((p) => ({ value: p, label: p, count: counts.get(p) }))],
      paisFilter,
      (v) => {
        paisFilter = v;
        refresh();
      },
      { className: 'chips--scroll' }
    )
  );
  if (pastCount) {
    fragment.append(
      h(
        'button',
        {
          class: 'link-btn past-toggle',
          type: 'button',
          onClick: () => {
            setSetting('showPastDays', !showPast);
            refresh();
          },
        },
        showPast ? 'Ocultar días pasados' : 'Ver ' + pastCount + (pastCount === 1 ? ' actividad pasada' : ' actividades pasadas')
      )
    );
  }

  if (!filtered.length) {
    fragment.append(h('div', { class: 'empty' }, h('p', {}, 'No hay días por mostrar. Toca «Ver actividades pasadas» para ver el histórico.')));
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
