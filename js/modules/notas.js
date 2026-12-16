import { h, openForm, confirmDialog, fmtDate, toast, attachContextMenu, todayISO } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { section, row, list, empty } from './common.js';

export const meta = { key: 'notas', label: 'Diario', icon: 'notas' };

const ANIMOS = ['😀', '🙂', '😐', '😕', '😍', '🤩', '😴', '🤒'];

const FIELDS = [
  { name: 'fecha', label: 'Fecha', type: 'date', section: 'Entrada' },
  { name: 'animo', label: 'Ánimo', type: 'select', options: ANIMOS, section: 'Entrada' },
  { name: 'titulo', label: 'Título', required: true, section: 'Entrada' },
  { name: 'contenido', label: 'Contenido', type: 'textarea', section: 'Texto' },
  { name: 'id', type: 'hidden' },
];

export function create() {
  openForm({
    title: 'Nueva nota',
    values: { fecha: todayISO(), animo: '🙂' },
    fields: FIELDS,
    onSubmit: async (data) => {
      await save('notas', data);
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
      await save('notas', data);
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
  const n = storeList('notas').length;
  return n ? n + (n === 1 ? ' entrada' : ' entradas') : '';
}

export function render() {
  const items = storeList('notas').sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (!items.length) {
    return empty('notas', 'Escribe el diario del viaje.', 'Añadir nota', create);
  }

  return h(
    'div',
    { class: 'journal' },
    ...items.map((n) => {
      const r = h(
        'article',
        { class: 'jcard', role: 'button', tabindex: '0', onClick: (e) => { if (!e.target.closest('button')) edit(n); } },
        h('div', { class: 'jcard__head' }, h('span', { class: 'jcard__mood' }, n.animo || '📝'), h('div', { class: 'jcard__meta' }, h('strong', {}, n.titulo), n.fecha ? h('small', {}, fmtDate(n.fecha)) : null)),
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
