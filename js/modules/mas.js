import { h, icon } from '../ui.js';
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
        tile({ key: 'frases', iconName: 'idioma', color: 'sun', title: 'Frases útiles', sub: 'Inglés e italiano, sin conexión' }),
        tile({ key: 'cartera', iconName: 'candado', color: 'plum', title: 'Cartera', sub: 'Entradas a pantalla completa' }),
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
