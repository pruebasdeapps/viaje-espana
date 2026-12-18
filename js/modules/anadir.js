// Botón + de la barra inferior: añadir lo más habitual en un par de toques.
import { h, icon, openSheet, closeSheet } from '../ui.js';
import { isAdmin } from '../profiles.js';
import { create as addGasto } from './gastos.js';
import { create as addActividad } from './itinerario.js';
import { create as addLugar } from './lugares.js';
import { create as addReserva } from './documentos.js';
import { create as addRecordatorio } from './recordatorios.js';
import { create as addNota } from './notas.js';
import { create as addEquipaje } from './checklist.js';
import { openCalc } from './calculadora.js';
import { importarArchivos } from './compartido.js';

const ITEMS = [
  { ic: 'euro', lb: 'Gasto', color: 'sea', fn: () => addGasto() },
  { ic: 'calendario', lb: 'Actividad', color: 'sun', fn: () => addActividad() },
  { ic: 'lugares', lb: 'Lugar', color: 'coral', fn: () => addLugar() },
  { ic: 'documentos', lb: 'Reserva', color: 'plum', fn: () => addReserva(), soloAdmin: true },
  { ic: 'reloj', lb: 'Recordatorio', color: 'rose', fn: () => addRecordatorio() },
  { ic: 'notas', lb: 'Nota privada', color: 'teal', fn: () => addNota() },
  { ic: 'maleta', lb: 'Equipaje', color: 'olive', fn: () => addEquipaje() },
  { ic: 'importar', lb: 'Importar archivo', color: 'sea', fn: () => importarArchivos() },
];

export function openAdd() {
  const go = (fn) => () => {
    closeSheet();
    setTimeout(fn, 280);
  };
  const grid = h(
    'div',
    { class: 'add-grid' },
    ...ITEMS.filter((it) => !it.soloAdmin || isAdmin()).map((it) =>
      h('button', { class: 'add-item', type: 'button', onClick: go(it.fn) }, h('span', { class: 'add-item__ic qa__ic--' + it.color }, icon(it.ic, { size: 22, strokeWidth: 2 })), h('span', { class: 'add-item__lb' }, it.lb))
    )
  );
  const calc = h(
    'button',
    { class: 'add-calc', type: 'button', onClick: go(openCalc) },
    icon('calculadora', { size: 22, strokeWidth: 2 }),
    h('span', {}, h('b', {}, 'Calculadora rápida'), h('small', {}, 'Euros y soles al cambio de hoy')),
    icon('chevron', { size: 18, strokeWidth: 2.4 })
  );
  openSheet({ title: 'Añadir', body: h('div', { class: 'add-sheet' }, grid, calc), leading: h('button', { class: 'nav-btn', type: 'button', onClick: closeSheet }, 'Cerrar') });
}
