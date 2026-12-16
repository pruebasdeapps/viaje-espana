// Datos del seguro de viaje: se rellenan a mano, se guardan en el móvil y se ven sin conexión.
import { h, icon, openForm, toast, fmtDate } from '../ui.js';
import { telUrl, openExternal } from '../platform.js';
import { list as storeList, save } from '../store.js';
import { section, row, list, empty } from './common.js';

export const meta = { key: 'seguro', label: 'Seguro', icon: 'candado' };

const FIELDS = [
  { name: 'aseguradora', label: 'Aseguradora', placeholder: 'Nombre de la compañía', section: 'Seguro' },
  { name: 'poliza', label: 'Número de póliza', section: 'Seguro' },
  { name: 'certificado', label: 'Número de contratación o certificado', placeholder: 'Opcional', section: 'Seguro' },
  { name: 'tomador', label: 'Tomador', placeholder: 'Quién contrató el seguro', section: 'Seguro' },
  { name: 'desde', label: 'Desde', type: 'date', section: 'Cobertura' },
  { name: 'hasta', label: 'Hasta', type: 'date', section: 'Cobertura' },
  { name: 'gastos_medicos', label: 'Gastos médicos cubiertos hasta', placeholder: 'Importe y moneda', section: 'Cobertura' },
  { name: 'telefono', label: 'Teléfono de asistencia 24 h', type: 'tel', placeholder: '+34 …, con prefijo', section: 'En caso de emergencia' },
  { name: 'email', label: 'Correo para siniestros', type: 'email', section: 'En caso de emergencia' },
  { name: 'contacto', label: 'Contacto de emergencia en Perú', placeholder: 'Nombre y teléfono', section: 'En caso de emergencia' },
  { name: 'notas', label: 'Notas y condiciones', type: 'textarea', placeholder: 'Franquicia, qué hacer primero…', section: 'En caso de emergencia' },
  { name: 'id', type: 'hidden' },
];

export function current() {
  return storeList('seguro')[0] || null;
}

export function editSeguro() {
  const cur = current();
  openForm({
    title: 'Datos del seguro',
    fields: FIELDS,
    values: cur || {},
    onSubmit: async (data) => {
      await save('seguro', { ...(cur || {}), ...data, id: cur ? cur.id : undefined });
      toast('Seguro guardado en este móvil', 'success');
      if (!location.hash.startsWith('#/seguro')) location.hash = '#/seguro';
    },
  });
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copiado', 'success');
  } catch (_) {
    toast('No se pudo copiar', 'error');
  }
}

function dataRow(label, value, { copyable = true } = {}) {
  if (!value) return null;
  return h(
    'div',
    { class: 'seg-row' },
    h('div', { class: 'seg-row__txt' }, h('small', {}, label), h('b', {}, value)),
    copyable ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Copiar ' + label, onClick: () => copy(value) }, icon('clip', { size: 18, strokeWidth: 2 })) : null
  );
}

export function title() {
  return 'Mi seguro';
}

export function subtitle() {
  return 'Datos de contratación';
}

export function primaryAction() {
  return { icon: 'lapiz', label: current() ? 'Editar seguro' : 'Añadir seguro', onClick: editSeguro };
}

export function render() {
  const s = current();
  if (!s) return empty('candado', 'Rellena una vez los datos del seguro y tendrás el teléfono de asistencia siempre a mano, sin internet.', 'Añadir datos del seguro', editSeguro);
  const fragment = h('div', {});
  fragment.append(h('p', { class: 'offline-note' }, icon('check', { size: 15, strokeWidth: 2.4 }), 'Guardado en este móvil · funciona sin internet'));
  if (s.telefono) {
    fragment.append(
      h(
        'div',
        { class: 'sos' },
        h('small', {}, 'Asistencia 24 h · toca para llamar'),
        h('b', {}, s.telefono),
        h('div', { class: 'sos__btns' }, h('button', { class: 'btn btn--block', type: 'button', onClick: () => openExternal(telUrl(s.telefono)) }, icon('telefono', { size: 18, strokeWidth: 2 }), 'Llamar ahora'), h('button', { class: 'btn btn--block', type: 'button', onClick: () => copy(s.telefono) }, 'Copiar número'))
      )
    );
  }
  fragment.append(
    section('Contratación', h('div', { class: 'list seg-list' }, dataRow('Aseguradora', s.aseguradora), dataRow('Número de póliza', s.poliza), dataRow('Certificado', s.certificado), dataRow('Tomador', s.tomador, { copyable: false }))),
    section('Cobertura', h('div', { class: 'list seg-list' }, dataRow('Vigencia', [s.desde, s.hasta].filter(Boolean).map(fmtDate).join(' → '), { copyable: false }), dataRow('Gastos médicos hasta', s.gastos_medicos, { copyable: false }))),
    section('En caso de emergencia', h('div', { class: 'list seg-list' }, dataRow('Correo para siniestros', s.email), dataRow('Contacto en Perú', s.contacto), dataRow('Notas', s.notas, { copyable: false })))
  );
  return fragment;
}
