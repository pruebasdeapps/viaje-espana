import { h, openForm, confirmDialog, toast, attachContextMenu, actionSheet, icon } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { get as getSetting } from '../settings.js';
import { CITY_COUNTRY, CITY_ORDER } from '../geo.js';
import { section, row, list, empty, stars, placeActions, chips, mapButton } from './common.js';
import { planSeg } from './common.js';
import { mapUrl, openExternal } from '../platform.js';
import { grupoPlegable } from '../plegable.js';

const CAT_PLAN = { Restaurante: 'Comida', 'Bar / Tapas': 'Comida', Atracción: 'Cultura', Museo: 'Cultura', Mirador: 'Paseo', Parque: 'Paseo', Compras: 'Compras', Playa: 'Playa' };

// Pasa un lugar al plan de un día: solo hay que elegir la fecha (y la hora si quieres).
export function anadirAlPlan(l) {
  const hosp = storeList('hospedajes').find((x) => x.ciudad === l.ciudad && x.fecha_in);
  openForm({
    title: 'Añadir al plan · ' + l.nombre,
    values: { fecha: hosp ? hosp.fecha_in : '' },
    fields: [
      { name: 'fecha', label: 'Día', type: 'date', required: true },
      { name: 'hora', label: 'Hora (opcional)', type: 'time' },
    ],
    onSubmit: async (d) => {
      await save('itinerario', { titulo: l.nombre, fecha: d.fecha, hora: d.hora || '', categoria: CAT_PLAN[l.categoria] || 'Otro', lugar: l.nombre, direccion: l.direccion || '', lat: l.lat || '', lng: l.lng || '', nota: l.nota || '', ciudad: l.ciudad || '' });
      toast('Añadido al plan del ' + d.fecha.split('-').reverse().join('/'), 'success');
    },
  });
}

export const meta = { key: 'lugares', label: 'Lugares', icon: 'lugares' };

const CATEGORIAS = ['Restaurante', 'Bar / Tapas', 'Atracción', 'Museo', 'Parque', 'Compras', 'Playa', 'Mirador', 'Otro'];
const CAT_STYLE = {
  Restaurante: ['cubiertos', 'sun'],
  'Bar / Tapas': ['copa', 'rose'],
  Atracción: ['estrella', 'coral'],
  Museo: ['museo', 'plum'],
  Parque: ['paseo', 'olive'],
  Compras: ['bolsa', 'rose'],
  Playa: ['ola', 'teal'],
  Mirador: ['ubicacion', 'sea'],
  Otro: ['lugares', 'gray'],
};
let filtro = '';
let ciudadFiltro = 'Todas';

function styleFor(cat) {
  const [iconName, iconColor] = CAT_STYLE[cat] || CAT_STYLE.Otro;
  return { iconName, iconColor };
}

function countryOf(l) {
  if (l.pais) return l.pais;
  return CITY_COUNTRY[l.ciudad] || 'Sin país';
}

function FIELDS() {
  const paises = getSetting('countryOrder') || [];
  return [
    { name: 'nombre', label: 'Nombre', required: true, section: 'Lugar' },
    { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS, section: 'Lugar' },
    { name: 'ciudad', label: 'Ciudad', section: 'Lugar' },
    { name: 'pais', label: 'País', type: 'combobox', options: paises, section: 'Lugar' },
    { name: 'direccion', label: 'Dirección', section: 'Ubicación' },
    { name: 'telefono', label: 'Teléfono', type: 'tel', section: 'Ubicación' },
    { name: 'lat', label: 'Latitud', section: 'Ubicación' },
    { name: 'lng', label: 'Longitud', section: 'Ubicación' },
    { name: 'rating', label: 'Valoración (1-5)', type: 'number', section: 'Opinión' },
    { name: 'url', label: 'Enlace web', type: 'url', section: 'Opinión' },
    { name: 'nota', label: 'Recomendaciones', type: 'textarea', section: 'Opinión' },
    { name: 'id', type: 'hidden' },
  ];
}

export function create() {
  openForm({
    title: 'Nuevo lugar',
    fields: FIELDS(),
    onSubmit: async (data) => {
      const maps_url = mapUrl({ nombre: data.nombre, ciudad: data.ciudad, direccion: data.direccion, lat: data.lat, lng: data.lng });
      const saved = await save('lugares', { ...data, maps_url });
      toast('Lugar guardado', 'success');
      autoLocate(saved);
    },
  });
}

// Si el lugar no tiene coordenadas, las busca para que salga en el mapa.
async function autoLocate(l) {
  if ((l.lat && l.lng) || !navigator.onLine) return;
  try {
    const { searchPlaces } = await import('../search.js');
    const r = (await searchPlaces([l.nombre, l.direccion, l.ciudad].filter(Boolean).join(' ')))[0];
    if (r && Number.isFinite(Number(r.lat))) await save('lugares', { ...l, lat: Number(r.lat), lng: Number(r.lng) });
  } catch (_) {
    /* sin ubicación */
  }
}

function edit(item) {
  openForm({
    title: 'Editar lugar',
    values: item,
    fields: FIELDS(),
    onSubmit: async (data) => {
      const maps_url = mapUrl({ nombre: data.nombre, ciudad: data.ciudad, direccion: data.direccion, lat: data.lat, lng: data.lng });
      await save('lugares', { ...data, maps_url });
      toast('Lugar guardado', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(l) {
  if (await confirmDialog('¿Eliminar «' + l.nombre + '»?', { title: 'Eliminar lugar' })) {
    await remove(l.id);
    toast('Eliminado', 'success');
    return true;
  }
  return false;
}

function actionsFor(l) {
  return placeActions(l, {
    extra: [
      { icon: 'calendario', label: 'Añadir al plan del día', onClick: () => anadirAlPlan(l) },
      { icon: 'clip', label: 'Copiar enlace de Maps', onClick: async () => { try { await navigator.clipboard.writeText(l.maps_url || mapUrl(l)); toast('Enlace copiado', 'success'); } catch (_) { toast('No se pudo copiar', 'error'); } } },
      l.url ? { icon: 'enlaces', label: 'Abrir web', onClick: () => openExternal(l.url) } : null,
      { icon: 'lapiz', label: 'Editar', onClick: () => edit(l) },
      { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(l) },
    ].filter(Boolean),
  });
}

export function primaryAction() {
  return { icon: 'plus', label: 'Añadir lugar', onClick: create };
}

function renderInner() {
  const all = storeList('lugares');
  const term = filtro.trim().toLowerCase();
  let items = term
    ? all.filter((l) => [l.nombre, l.ciudad, l.categoria, l.nota, l.direccion].join(' ').toLowerCase().includes(term))
    : all;
  if (ciudadFiltro !== 'Todas') items = items.filter((l) => l.ciudad === ciudadFiltro);

  const fragment = h('div', {});

  if (all.length) {
    const search = h('input', {
      class: 'search',
      type: 'search',
      placeholder: 'Buscar lugar, ciudad o categoría…',
      value: filtro,
      onInput: (e) => {
        filtro = e.target.value;
        const page = e.target.closest('.page');
        const content = page.lastChild;
        const next = render();
        page.replaceChild(next, content);
        const input = next.querySelector('.search');
        if (!input) return;
        if (input) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      },
    });
    fragment.append(h('div', { class: 'search-wrap search-wrap--row' }, search));
    const ciudades = new Map();
    for (const l of all) if (l.ciudad) ciudades.set(l.ciudad, (ciudades.get(l.ciudad) || 0) + 1);
    if (ciudadFiltro !== 'Todas' && !ciudades.has(ciudadFiltro)) ciudadFiltro = 'Todas';
    if (ciudades.size > 1) {
      const ordered = [...ciudades.keys()].sort((a, b) => {
        const ia = CITY_ORDER.indexOf(a);
        const ib = CITY_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
      });
      fragment.append(
        chips(
          [{ value: 'Todas', label: 'Todas', count: all.length }, ...ordered.map((c) => ({ value: c, label: c, count: ciudades.get(c) }))],
          ciudadFiltro,
          (v) => {
            ciudadFiltro = v;
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          },
          { className: 'chips--scroll' }
        )
      );
    }
  }

  if (!items.length) {
    fragment.append(
      all.length
        ? empty('buscar', 'Sin resultados para «' + filtro + '».')
        : empty('lugares', 'Guarda restaurantes y sitios que quieras visitar.', 'Añadir lugar', create)
    );
    return fragment;
  }

  const byPais = new Map();
  for (const l of items) {
    const pais = countryOf(l);
    if (!byPais.has(pais)) byPais.set(pais, new Map());
    const byCity = byPais.get(pais);
    const c = l.ciudad || 'Sin ciudad';
    if (!byCity.has(c)) byCity.set(c, []);
    byCity.get(c).push(l);
  }

  const order = getSetting('countryOrder') || [];
  const paisOrder = [...byPais.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });

  for (const pais of paisOrder) {
    const byCity = byPais.get(pais);
    const cityOrder = [...byCity.keys()].sort((a, b) => {
      const ia = CITY_ORDER.indexOf(a);
      const ib = CITY_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    const cityBlocks = cityOrder.map((ciudad) => {
      const rows = byCity.get(ciudad).map((l) => {
        const st = styleFor(l.categoria);
        const r = row({
          iconName: st.iconName,
          iconColor: st.iconColor,
          title: l.nombre,
          sub: [l.categoria, l.direccion].filter(Boolean).join(' · ') || null,
          accessory: h('button', { class: 'btn btn--small', type: 'button', 'aria-label': 'Añadir al plan del día', onClick: (e) => { e.stopPropagation(); anadirAlPlan(l); } }, icon('plus', { size: 16, strokeWidth: 2.4 }), 'Plan'),
          wrap: true,
          onClick: () => actionSheet({ title: l.nombre, items: actionsFor(l) }),
        });
        attachContextMenu(r, () => actionsFor(l), { button: false });
        return r;
      });
      return grupoPlegable({ clave: 'lug:' + ciudad, titulo: ciudad, iconName: 'lugares', extra: pais, cuenta: rows.length, abierto: !!term, hijos: [list(...rows)] });
    });

    fragment.append(...cityBlocks);
  }
  return fragment;
}

export function title() {
  return 'Plan';
}

export function render() {
  const frag = h('div', {});
  frag.append(planSeg('lugares'), renderInner());
  return frag;
}
