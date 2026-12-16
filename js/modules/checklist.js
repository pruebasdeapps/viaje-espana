import { h, openForm, confirmDialog, toast, attachContextMenu, openSheet, closeSheet, icon } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { section, row, list, empty, checkEl, progressRing } from './common.js';
import { get as getSetting } from '../settings.js';
import { suggestChecklist } from '../ai.js';

export const meta = { key: 'checklist', label: 'Equipaje', icon: 'maleta' };

const CATEGORIAS = ['Documentos', 'Ropa', 'Tecnología', 'Salud', 'Aseo', 'Niños', 'Otros'];
const CAT_STYLE = {
  Documentos: ['documentos', 'plum'],
  Ropa: ['maleta', 'coral'],
  Tecnología: ['wifi', 'sea'],
  Salud: ['info', 'red'],
  Aseo: ['ola', 'teal'],
  Niños: ['persona', 'sun'],
  Otros: ['checklist', 'gray'],
};
let soloPendientes = false;
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

function styleFor(c) {
  const [iconName, iconColor] = CAT_STYLE[c] || CAT_STYLE.Otros;
  return { iconName, iconColor };
}

const FIELDS = [
  { name: 'titulo', label: 'Ítem', required: true, section: 'Ítem' },
  { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS, section: 'Ítem' },
  { name: 'cantidad', label: 'Cantidad', type: 'number', section: 'Detalles' },
  { name: 'asignado', label: 'Asignado a', type: 'combobox', options: [], section: 'Detalles' },
  { name: 'hecho', label: 'Listo / empacado', type: 'checkbox', section: 'Detalles' },
  { name: 'id', type: 'hidden' },
];

function fields() {
  return FIELDS.map((f) => (f.name === 'asignado' ? { ...f, options: getSetting('people') || [] } : f));
}

export function create() {
  openForm({
    title: 'Nuevo ítem',
    values: { asignado: getSetting('currentPerson') || '' },
    fields: fields(),
    onSubmit: async (data) => {
      await save('checklist', data);
      toast('Ítem guardado', 'success');
    },
  });
}

function edit(item) {
  openForm({
    title: 'Editar ítem',
    values: item,
    fields: fields(),
    onSubmit: async (data) => {
      await save('checklist', data);
      toast('Ítem guardado', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(it) {
  if (await confirmDialog('¿Eliminar «' + it.titulo + '»?', { title: 'Eliminar ítem' })) {
    await remove(it.id);
    toast('Eliminado', 'success');
    return true;
  }
  return false;
}

export function primaryAction() {
  return { icon: 'plus', label: 'Añadir ítem', onClick: create };
}

async function suggest() {
  const have = storeList('checklist').map((c) => c.titulo).join(', ');
  const cities = [...new Set(storeList('lugares').map((l) => l.ciudad).filter(Boolean))].slice(0, 8).join(', ') || 'España, Italia, Francia';
  toast('Generando sugerencias…');
  try {
    const items = await suggestChecklist({ cities, have });
    if (!items.length) throw new Error('No se obtuvieron sugerencias');
    showSuggestions(items);
  } catch (e) {
    toast(e.message, 'error');
  }
}

function showSuggestions(items) {
  const listEl = h('div', { class: 'list' });
  items.forEach((sug) => {
    let added = false;
    const r = row({
      iconName: 'plus',
      iconColor: 'olive',
      title: sug,
      onClick: async () => {
        if (added) return;
        added = true;
        await save('checklist', { titulo: sug, categoria: 'Otros', hecho: false });
        toast('Añadido al equipaje', 'success');
        r.classList.add('row--added');
        r.querySelector('.row__title').textContent = '✓ ' + sug;
      },
    });
    listEl.append(r);
  });
  openSheet({ title: 'Sugerencias de equipaje', body: h('div', {}, h('p', { class: 'section__footer' }, 'Toca una sugerencia para añadirla a tu lista.'), listEl), leading: h('button', { class: 'nav-btn', type: 'button', onClick: closeSheet }, 'Listo') });
}

export function subtitle() {
  const items = storeList('checklist');
  const done = items.filter((i) => i.hecho).length;
  return items.length ? done + ' de ' + items.length + ' listos' : '';
}

export function render() {
  const items = storeList('checklist');
  if (!items.length) {
    return empty('maleta', 'Tu lista de equipaje está vacía.', 'Añadir ítem', create);
  }

  const done = items.filter((i) => i.hecho).length;
  const pct = Math.round((done / items.length) * 100);

  const me = getSetting('currentPerson');
  const fragment = h('div', {});
  fragment.append(
    h(
      'div',
      { class: 'card pack' },
      progressRing(pct, 56),
      h(
        'div',
        { class: 'pack__info' },
        h('strong', {}, pct === 100 ? '¡Todo listo para volar!' : done + ' de ' + items.length + ' cosas listas'),
        h('span', { class: 'muted small' }, pct === 100 ? 'Buen viaje 🧳' : items.length - done + ' pendientes')
      )
    )
  );

  fragment.append(
    h(
      'div',
      { class: 'toolbar' },
      h(
        'div',
        { class: 'segmented segmented--inline' },
        h('button', { class: !soloPendientes ? 'active' : '', type: 'button', onClick: () => { soloPendientes = false; refresh(); } }, 'Todo'),
        h('button', { class: soloPendientes === true ? 'active' : '', type: 'button', onClick: () => { soloPendientes = true; refresh(); } }, 'Pendientes'),
        me ? h('button', { class: soloPendientes === 'mios' ? 'active' : '', type: 'button', onClick: () => { soloPendientes = 'mios'; refresh(); } }, 'Míos') : null
      ),
      h('button', { class: 'btn btn--small btn--ai', type: 'button', onClick: suggest }, icon('chispa', { size: 16, strokeWidth: 2 }), 'Sugerir con IA')
    )
  );

  const groups = new Map();
  const visibles = soloPendientes === 'mios' ? items.filter((x) => x.asignado === me) : soloPendientes ? items.filter((x) => !x.hecho) : items;
  for (const it of visibles) {
    const key = it.categoria || 'Otros';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }

  for (const [cat, listItems] of groups) {
    const rows = listItems.map((it) => {
      const r = row({
        leading: checkEl(it.hecho, (v) => save('checklist', { ...it, hecho: v }), it.hecho ? 'Marcar como pendiente' : 'Marcar como listo'),
        title: it.titulo,
        sub: [it.cantidad ? '×' + it.cantidad : '', it.asignado].filter(Boolean).join(' · ') || null,
        done: it.hecho,
        onClick: () => edit(it),
      });
      attachContextMenu(r, () => [
        { label: it.hecho ? 'Marcar como pendiente' : 'Marcar como listo', onClick: () => save('checklist', { ...it, hecho: !it.hecho }) },
        { icon: 'lapiz', label: 'Editar', onClick: () => edit(it) },
        { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(it) },
      ]);
      return r;
    });
    const st = styleFor(cat);
    const catDone = listItems.filter((x) => x.hecho).length;
    fragment.append(
      h(
        'section',
        { class: 'section' },
        h('div', { class: 'section__header section__header--row' }, h('span', { class: 'cat-head' }, h('span', { class: 'cat-dot cat-dot--' + st.iconColor }), cat), h('span', { class: 'section__total' }, catDone + '/' + listItems.length)),
        list(...rows)
      )
    );
  }
  if (soloPendientes === true && done === items.length) fragment.append(empty('check', '¡No queda nada pendiente!'));
  if (soloPendientes === 'mios' && !visibles.length) fragment.append(empty('maleta', 'No tienes cosas asignadas. Edita un ítem y elige «Asignado a».'));
  return fragment;
}
