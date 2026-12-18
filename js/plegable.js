// Grupo plegable reutilizable (Reservas, Hoteles, Itinerario): cerrado por defecto.
import { h, icon } from './ui.js';

const abiertos = new Set();

export function abrirGrupo(clave) {
  abiertos.add('g:' + clave);
  abiertos.add('c:g:' + clave);
}

export function grupoPlegable({ clave, titulo, iconName = 'documentos', cuenta, extra, hijos, abierto = false }) {
  const k = 'g:' + clave;
  const det = h(
    'details',
    { class: 'grupo-res' },
    h('summary', { class: 'grupo-res__head' }, h('span', { class: 'grupo-res__ic' }, icon(iconName, { size: 20, strokeWidth: 2 })), h('b', {}, titulo), extra ? h('small', { class: 'grupo-res__x' }, extra) : null, cuenta != null ? h('span', { class: 'grupo-res__n' }, String(cuenta)) : null, icon('chevron', { size: 16, strokeWidth: 2.4 })),
    h('div', { class: 'grupo-res__body' }, ...hijos)
  );
  if (abiertos.has(k) || (abierto && !abiertos.has('c:' + k))) det.open = true;
  det.addEventListener('toggle', () => {
    abiertos.add('c:' + k);
    if (det.open) abiertos.add(k);
    else abiertos.delete(k);
  });
  return det;
}
