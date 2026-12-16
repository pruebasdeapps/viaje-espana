import { h, icon, openForm, toast } from '../ui.js';
import { get as getSetting, set as setSetting } from '../settings.js';
import { myBudget, openBudgetForm } from './presupuesto.js';
import { current as seguroActual } from './seguro.js';
import { list as storeList } from '../store.js';
import { currentUser } from '../sync.js';
import { SYNC_ENABLED } from '../config.js';
import { section, row, list } from './common.js';
import { open as openAsistente } from './asistente.js';
import { startTour } from '../tour.js';

export const meta = { key: 'mas', label: 'Más', icon: 'mas' };

export function subtitle() {
  return '';
}

// Los 4 pasos para dejar el viaje listo. Viven aquí; en Inicio solo hay un botón que lleva a esta tarjeta.
export function editTrip() {
  openForm({
    title: 'Crear el viaje',
    values: { tripName: getSetting('tripName') || '', tripStart: getSetting('tripStart') || '', tripEnd: getSetting('tripEnd') || '' },
    fields: [
      { name: 'tripName', label: 'Nombre del viaje', required: true, section: 'Viaje' },
      { name: 'tripStart', label: 'Primer día', type: 'date', required: true, section: 'Fechas' },
      { name: 'tripEnd', label: 'Último día', type: 'date', required: true, section: 'Fechas' },
    ],
    onSubmit: async (data) => {
      if (data.tripEnd && data.tripStart && data.tripEnd < data.tripStart) {
        toast('El último día no puede ser antes del primero', 'error');
        throw new Error('fechas');
      }
      setSetting('tripName', data.tripName);
      setSetting('tripStart', data.tripStart || '');
      setSetting('tripEnd', data.tripEnd || '');
      toast('Viaje guardado', 'success');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    },
  });
}

export function setupSteps() {
  return [
    { done: Boolean(getSetting('tripStart') && getSetting('tripEnd')), t: 'Crear el viaje', s: 'Nombre y fechas', go: editTrip },
    { done: Boolean(seguroActual()), t: 'Datos del seguro', s: 'Póliza y teléfono de asistencia', go: () => (location.hash = '#/seguro') },
    { done: storeList('documentos').length > 0, t: 'Primera reserva', s: 'Un billete, hotel o entrada', go: () => (location.hash = '#/documentos') },
    { done: Boolean(myBudget()), t: 'Tu presupuesto', s: 'Total y por día', go: openBudgetForm },
  ];
}
export const tripConfigured = () => setupSteps().every((x) => x.done);

function setupCard() {
  const steps = setupSteps();
  const n = steps.filter((x) => x.done).length;
  if (n === steps.length) return null;
  return h(
    'div',
    { class: 'setup', id: 'pasos' },
    h('div', { class: 'setup__head' }, h('small', {}, n + ' de ' + steps.length + ' pasos'), h('b', {}, 'Prepara el viaje'), h('div', { class: 'setup__bar' }, ...steps.map((x) => h('i', { class: x.done ? 'on' : '' })))),
    h(
      'div',
      { class: 'list' },
      ...steps.map((x, i) =>
        row({ leading: h('span', { class: 'setup__n' + (x.done ? ' setup__n--done' : '') }, x.done ? icon('check', { size: 15, strokeWidth: 3 }) : String(i + 1)), title: x.t, sub: x.s, chevron: true, onClick: x.go })
      )
    )
  );
}

function tile({ key, iconName, color, title, sub }) {
  return h(
    'a',
    { class: 'tile tile--' + color, href: '#/' + key },
    h('span', { class: 'tile__ic' }, icon(iconName, { size: 22, strokeWidth: 2 })),
    h('span', { class: 'tile__title' }, title),
    h('span', { class: 'tile__sub' }, sub)
  );
}

const plural = (n, one, many) => (n === 0 ? 'Sin ' + many : n === 1 ? '1 ' + one : n + ' ' + many);

export function render() {
  const fragment = h('div', {});
  const n = (c) => storeList(c).length;
  const check = storeList('checklist');
  const listos = check.filter((c) => c.hecho).length;

  const pasos = setupCard();
  if (pasos) fragment.append(pasos);
  fragment.append(
    h(
      'button',
      { class: 'ai-card', type: 'button', onClick: openAsistente },
      h('span', { class: 'ai-card__ic' }, icon('chispa', { size: 26, strokeWidth: 1.9 })),
      h('span', { class: 'ai-card__txt' }, h('strong', {}, 'Pregúntale a Papacito'), h('small', {}, '«¿Qué toca mañana?», «¿Quién debe a quién?»')),
      icon('chevron', { size: 18, strokeWidth: 2.4 })
    )
  );

  fragment.append(
    section(
      'Organización',
      h(
        'div',
        { class: 'tiles' },
        tile({ key: 'documentos', iconName: 'documentos', color: 'plum', title: 'Reservas', sub: plural(n('documentos') + n('hospedajes'), 'documento', 'documentos') }),
        tile({ key: 'recordatorios', iconName: 'reloj', color: 'sun', title: 'Recordatorios', sub: 'Avisos y calendario' }),
        tile({ key: 'checklist', iconName: 'maleta', color: 'olive', title: 'Equipaje', sub: check.length ? listos + ' de ' + check.length + ' listos' : 'Sin artículos' }),
        tile({ key: 'notas', iconName: 'notas', color: 'teal', title: 'Notas', sub: 'Privadas, solo tú' }),
        tile({ key: 'enlaces', iconName: 'enlaces', color: 'sea', title: 'Recursos', sub: 'Enlaces y teléfonos' }),
        tile({ key: 'seguro', iconName: 'candado', color: 'coral', title: 'Seguro', sub: 'Póliza y asistencia 24 h' })
      )
    )
  );

  const user = currentUser();
  fragment.append(
    section(
      'Ayuda y cuenta',
      list(
        row({ iconName: 'ajustes', iconColor: 'gray', title: 'Configuración', sub: 'Viaje, monedas, sincronización y familia', chevron: true, onClick: () => (location.hash = '#/ajustes') }),
        row({ iconName: 'info', iconColor: 'tint', title: 'Guía interactiva', sub: 'Repasa la app paso a paso', chevron: true, onClick: () => startTour() }),
        row({ iconName: user ? 'persona' : 'candado', iconColor: user ? 'olive' : 'gray', title: user ? user.email || 'Sesión activa' : 'Iniciar sesión', sub: user ? 'Todo se sincroniza entre dispositivos' : SYNC_ENABLED ? 'Para compartir el viaje con la familia' : 'Solo en este dispositivo', chevron: true, onClick: () => (location.hash = '#/ajustes') })
      )
    )
  );
  return fragment;
}
