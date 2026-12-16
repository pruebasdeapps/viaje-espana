import { h, openForm, confirmDialog, toast, attachContextMenu } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { section, row, list, empty } from './common.js';
import { openExternal } from '../platform.js';

export const meta = { key: 'enlaces', label: 'Recursos', icon: 'enlaces' };

const CATEGORIAS = ['Transporte', 'Alojamiento', 'Cultura', 'Comida', 'Utilidad', 'Emergencia', 'Otro'];
const CAT_STYLE = {
  Transporte: ['tren', 'teal'],
  Alojamiento: ['casa', 'plum'],
  Cultura: ['museo', 'coral'],
  Comida: ['cubiertos', 'sun'],
  Utilidad: ['ajustes', 'sea'],
  Emergencia: ['telefono', 'red'],
  Otro: ['enlaces', 'gray'],
};

function styleFor(c) {
  const [iconName, iconColor] = CAT_STYLE[c] || CAT_STYLE.Otro;
  return { iconName, iconColor };
}

function normalizeUrl(url) {
  if (!url) return url;
  return /^https?:\/\//i.test(url) ? url : 'https://' + url;
}

const FIELDS = [
  { name: 'titulo', label: 'Título', required: true, section: 'Recurso' },
  { name: 'url', label: 'URL', type: 'url', required: true, section: 'Recurso' },
  { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS, section: 'Recurso' },
  { name: 'nota', label: 'Descripción', type: 'textarea', section: 'Detalles' },
  { name: 'id', type: 'hidden' },
];

export function create() {
  openForm({
    title: 'Nuevo recurso',
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('enlaces', { ...data, url: normalizeUrl(data.url) });
      toast('Recurso guardado', 'success');
    },
  });
}

function edit(item) {
  openForm({
    title: 'Editar recurso',
    values: item,
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('enlaces', { ...data, url: normalizeUrl(data.url) });
      toast('Recurso guardado', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(e) {
  if (await confirmDialog('¿Eliminar «' + e.titulo + '»?', { title: 'Eliminar recurso' })) {
    await remove(e.id);
    toast('Eliminado', 'success');
    return true;
  }
  return false;
}

export function primaryAction() {
  return { icon: 'plus', label: 'Añadir recurso', onClick: create };
}

export function render() {
  const items = storeList('enlaces');
  if (!items.length) {
    return empty('enlaces', 'Guarda webs útiles del viaje.', 'Añadir recurso', create);
  }

  const groups = new Map();
  for (const e of items) {
    const key = e.categoria || 'Otro';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }

  const fragment = h('div', {});
  for (const [cat, listItems] of groups) {
    const rows = listItems.map((e) => {
      const st = styleFor(cat);
      const r = row({
        iconName: st.iconName,
        iconColor: st.iconColor,
        title: e.titulo,
        sub: e.nota || String(e.url || '').replace(/^https?:\/\//, ''),
        chevron: true,
        href: e.url || null,
        onClick: e.url ? null : () => edit(e),
      });
      attachContextMenu(r, () => [
        { icon: 'enlaces', label: 'Abrir enlace', onClick: () => openExternal(e.url) },
        {
          icon: 'clip', label: 'Copiar enlace',
          onClick: () => navigator.clipboard && navigator.clipboard.writeText(e.url).then(() => toast('Enlace copiado', 'success')),
        },
        { icon: 'lapiz', label: 'Editar', onClick: () => edit(e) },
        { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(e) },
      ]);
      return r;
    });
    fragment.append(section(cat, list(...rows)));
  }
  return fragment;
}
