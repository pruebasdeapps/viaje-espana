import { h, icon } from '../ui.js';
import { list as storeList } from '../store.js';
import { currentUser } from '../sync.js';
import { SYNC_ENABLED } from '../config.js';
import { section, row, list } from './common.js';
import { open as openAsistente } from './asistente.js';

export const meta = { key: 'mas', label: 'Más', icon: 'mas' };

export function subtitle() {
  const user = currentUser();
  if (!SYNC_ENABLED) return 'Solo en este dispositivo';
  return user ? 'Sincronizado · ' + (user.email || '') : 'Sin iniciar sesión';
}

function tile({ key, iconName, color, title, count, sub }) {
  return h(
    'a',
    { class: 'tile tile--' + color, href: '#/' + key },
    h('span', { class: 'tile__ic' }, icon(iconName, { size: 22, strokeWidth: 2 })),
    h('span', { class: 'tile__title' }, title),
    h('span', { class: 'tile__sub' }, sub != null ? sub : count === 1 ? '1 elemento' : count + ' elementos')
  );
}

export function render() {
  const fragment = h('div', {});
  const n = (c) => storeList(c).length;
  const check = storeList('checklist');
  const listos = check.filter((c) => c.hecho).length;

  fragment.append(
    section(
      'Organización',
      h(
        'div',
        { class: 'tiles' },
        tile({ key: 'documentos', iconName: 'documentos', color: 'plum', title: 'Reservas', count: n('documentos') }),
        tile({ key: 'recordatorios', iconName: 'reloj', color: 'rose', title: 'Recordatorios', sub: 'Avisos y calendario' }),
        tile({ key: 'mapa', iconName: 'mapa', color: 'teal', title: 'Mapa del viaje', sub: 'Todo en un mapa' }),
        tile({ key: 'hospedajes', iconName: 'casa', color: 'teal', title: 'Hospedaje', count: n('hospedajes') }),
        tile({ key: 'checklist', iconName: 'maleta', color: 'sun', title: 'Equipaje', sub: check.length ? listos + ' de ' + check.length + ' listos' : 'Sin ítems' }),
        tile({ key: 'notas', iconName: 'notas', color: 'rose', title: 'Diario', count: n('notas') }),
        tile({ key: 'enlaces', iconName: 'enlaces', color: 'sea', title: 'Recursos', count: n('enlaces') }),
        tile({ key: 'ajustes', iconName: 'ajustes', color: 'gray', title: 'Configuración', sub: 'Personas, monedas…' })
      )
    )
  );

  fragment.append(
    section(
      'Asistente',
      h(
        'button',
        { class: 'ai-card', type: 'button', onClick: openAsistente },
        h('span', { class: 'ai-card__ic' }, icon('chispa', { size: 26, strokeWidth: 1.9 })),
        h('span', { class: 'ai-card__txt' }, h('strong', {}, 'Pregúntale a Papacito'), h('small', {}, '«¿Qué toca mañana?», «¿Quién debe a quién?», «Restaurantes en Roma»…')),
        icon('chevron', { size: 18, strokeWidth: 2.4 })
      )
    )
  );

  const user = currentUser();
  fragment.append(
    section(
      'Cuenta',
      list(
        row({
          iconName: user ? 'persona' : 'candado',
          iconColor: user ? 'olive' : 'gray',
          title: user ? user.email || 'Sesión activa' : 'Iniciar sesión',
          sub: user ? 'Todo se sincroniza entre dispositivos' : SYNC_ENABLED ? 'Para compartir el viaje con la familia' : 'Solo en este dispositivo',
          chevron: true,
          onClick: () => (location.hash = '#/ajustes'),
        })
      )
    )
  );

  return fragment;
}
