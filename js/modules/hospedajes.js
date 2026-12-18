import { isAdmin } from '../profiles.js';
import { grupoPlegable } from '../plegable.js';
import { h, openForm, confirmDialog, fmtDate, fmtMoney, toast, attachContextMenu, todayISO } from '../ui.js';
import { openExternal } from '../platform.js';
import { list as storeList, save, remove } from '../store.js';
import { section, row, list, empty, placeActions } from './common.js';

export const meta = { key: 'hospedajes', label: 'Hospedaje', icon: 'casa' };

const TIPOS = ['Hotel', 'Apartamento', 'Airbnb', 'Hostal', 'Otro'];

const FIELDS = [
  { name: 'nombre', label: 'Nombre', required: true, section: 'Hospedaje' },
  { name: 'ciudad', label: 'Ciudad', required: true, section: 'Hospedaje' },
  { name: 'tipo', label: 'Tipo', type: 'select', options: TIPOS, section: 'Hospedaje' },
  { name: 'fecha_in', label: 'Check-in', type: 'date', section: 'Fechas' },
  { name: 'fecha_out', label: 'Check-out', type: 'date', section: 'Fechas' },
  { name: 'noches', label: 'Noches', type: 'number', section: 'Fechas', placeholder: 'Se calcula solo' },
  { name: 'precio', label: 'Precio total (EUR)', type: 'number', section: 'Detalles' },
  { name: 'direccion', label: 'Dirección', section: 'Detalles' },
  { name: 'url', label: 'Enlace (web / reserva)', type: 'url', section: 'Detalles' },
  { name: 'nota', label: 'Notas', type: 'textarea', section: 'Detalles' },
  { name: 'id', type: 'hidden' },
];

export function create() {
  if (!isAdmin()) return void toast('Solo el administrador cambia las reservas, fechas y vuelos', 'info');
  openForm({
    title: 'Nuevo hospedaje',
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('hospedajes', withNights(data));
      toast('Hospedaje guardado', 'success');
    },
  });
}

function edit(item) {
  if (!isAdmin()) return void toast('Solo el administrador cambia las reservas, fechas y vuelos', 'info');
  openForm({
    title: 'Editar hospedaje',
    values: item,
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('hospedajes', withNights(data));
      toast('Hospedaje guardado', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(item) {
  if (!isAdmin()) return void toast('Solo el administrador cambia las reservas, fechas y vuelos', 'info');
  if (await confirmDialog('¿Eliminar «' + item.nombre + '»?', { title: 'Eliminar hospedaje' })) {
    await remove(item.id);
    toast('Eliminado', 'success');
    return true;
  }
  return false;
}

// Calcula las noches a partir de las fechas si no se escribieron a mano.
function withNights(data) {
  if ((data.noches === '' || data.noches == null) && data.fecha_in && data.fecha_out) {
    const n = Math.round((new Date(data.fecha_out + 'T00:00:00') - new Date(data.fecha_in + 'T00:00:00')) / 86400000);
    if (n > 0) return { ...data, noches: n };
  }
  return data;
}

function nightsOf(x) {
  return Number(withNights(x).noches) || 0;
}

export function primaryAction() {
  return isAdmin() ? { icon: 'plus', label: 'Añadir hospedaje', onClick: create } : null;
}

export function subtitle() {
  const items = storeList('hospedajes');
  const noches = items.reduce((s, x) => s + nightsOf(x), 0);
  const total = items.reduce((s, x) => s + (Number(x.precio) || 0), 0);
  return [noches ? noches + ' noches' : '', total ? fmtMoney(total) : ''].filter(Boolean).join(' · ');
}

export function render() {
  const items = storeList('hospedajes');
  if (!items.length) {
    return empty('casa', 'Registra los alojamientos del viaje.', 'Añadir hospedaje', create);
  }

  const groups = new Map();
  const sorted = [...items].sort((a, b) => (a.fecha_in || '9').localeCompare(b.fecha_in || '9'));
  for (const x of sorted) {
    const key = x.ciudad || 'Sin ciudad';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }

  const fragment = h('div', {});
  for (const [ciudad, listItems] of groups) {
    const rows = listItems.map((h) => {
      const rango = [h.fecha_in, h.fecha_out].filter(Boolean).map(fmtDate).join(' → ') || null;
      const n = nightsOf(h);
      const hoy = todayISO();
      const now = h.fecha_in && h.fecha_out && h.fecha_in <= hoy && h.fecha_out > hoy;
      const r = row({
        iconName: 'casa',
        iconColor: now ? 'coral' : 'plum',
        title: h.nombre,
        sub: [h.tipo, rango, n ? n + (n === 1 ? ' noche' : ' noches') : ''].filter(Boolean).join(' · ') || null,
        note: [h.direccion, h.nota].filter(Boolean).join('\n') || null,
        detail: h.precio ? fmtMoney(h.precio) : '',
        detailStrong: true,
        wrap: true,
        className: now ? 'row--highlight' : '',
        onClick: () => (isAdmin() ? edit(h) : null),
      });
      attachContextMenu(r, () =>
        placeActions(
          { nombre: h.nombre, direccion: h.direccion, ciudad: h.ciudad },
          {
            extra: [
              h.url ? { icon: 'enlaces', label: 'Abrir enlace', onClick: () => openExternal(h.url) } : null,
              isAdmin() ? { icon: 'lapiz', label: 'Editar', onClick: () => edit(h) } : null,
              isAdmin() ? { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(h) } : null,
            ].filter(Boolean),
          }
        )
      );
      return r;
    });
    fragment.append(grupoPlegable({ clave: 'hosp:' + ciudad, titulo: ciudad, iconName: 'casa', cuenta: rows.length, hijos: [list(...rows)] }));
  }
  return fragment;
}
