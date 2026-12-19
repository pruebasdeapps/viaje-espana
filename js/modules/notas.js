import { h, icon, openForm, confirmDialog, fmtDate, toast, attachContextMenu, todayISO } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { section, row, list, empty } from './common.js';
import { get as getSetting } from '../settings.js';

export const meta = { key: 'notas', label: 'Notas', icon: 'notas' };

const yo = () => getSetting('currentPerson') || '';
// Cada persona ve solo sus notas (también en un móvil compartido).
const mias = () => storeList('notas').filter((n) => !n.autor || n.autor === yo());

const FIELDS = [
  { name: 'titulo', label: 'Título', required: true, section: 'Nota privada' },
  { name: 'contenido', label: 'Escribe aquí', type: 'textarea', section: 'Texto', principal: true },
  { name: 'fecha', label: 'Fecha', type: 'date', section: 'Más' },
  { name: 'id', type: 'hidden' },
];

export function create() {
  openForm({
    title: 'Nueva nota',
    values: { fecha: todayISO() },
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('notas', { ...data, autor: yo() });
      toast('Nota guardada', 'success');
    },
  });
}

function edit(item) {
  openForm({
    title: 'Editar nota',
    values: item,
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('notas', { ...data, autor: item.autor || yo() });
      toast('Nota guardada', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(n) {
  if (await confirmDialog('¿Eliminar «' + n.titulo + '»?', { title: 'Eliminar nota' })) {
    await remove(n.id);
    toast('Eliminada', 'success');
    return true;
  }
  return false;
}

export function primaryAction() {
  return { icon: 'plus', label: 'Añadir nota', onClick: create };
}

export function subtitle() {
  const n = mias().length;
  return 'Privadas: solo tú las ves' + (n ? ' · ' + n : '');
}

export function render() {
  const items = mias().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (!items.length) {
    return empty('notas', 'Apunta lo que quieras. Solo tú podrás verlo.', 'Añadir nota', create);
  }

  return h(
    'div',
    { class: 'journal' },
    ...items.map((n) => {
      const r = h(
        'article',
        { class: 'jcard', onClick: (e) => { if (!e.target.closest('button')) edit(n); } },
        h('div', { class: 'jcard__head', role: 'button', tabindex: '0', 'aria-label': 'Editar nota ' + (n.titulo || ''), onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit(n); } } }, h('span', { class: 'jcard__mood' }, icon('notas', { size: 20 })), h('div', { class: 'jcard__meta' }, h('strong', {}, n.titulo), n.fecha ? h('small', {}, fmtDate(n.fecha)) : null)),
        n.contenido ? h('p', { class: 'jcard__text' }, n.contenido) : null
      );
      attachContextMenu(r, () => [
        { icon: 'lapiz', label: 'Editar', onClick: () => edit(n) },
        { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(n) },
      ]);
      return r;
    })
  );
}
