import { h, icon } from '../ui.js';
import { list as storeList } from '../store.js';
import { currentUser } from '../sync.js';
import { SYNC_ENABLED } from '../config.js';
import { section, row, list } from './common.js';
import { open as openAsistente } from './asistente.js';
import { startTour } from '../tour.js';
import { isAdmin } from '../profiles.js';
import { misDocumentos } from './cartera.js';
import { abrirCheckins, checkinsPendientes } from '../checkin.js';

export const meta = { key: 'mas', label: 'Más', icon: 'mas' };

export function subtitle() {
  return '';
}

const plural = (n, one, many) => (n === 0 ? 'Sin ' + many : n === 1 ? '1 ' + one : n + ' ' + many);

export function render() {
  const fragment = h('div', {});
  const n = (c) => storeList(c).length;
  const check = storeList('checklist');
  const listos = check.filter((c) => c.hecho).length;
  const go = (key) => () => (location.hash = '#/' + key);
  const fila = (iconName, iconColor, title, sub, onClick) => row({ iconName, iconColor, title, sub, chevron: true, onClick });

  fragment.append(
    h(
      'button',
      { class: 'ai-card', type: 'button', onClick: openAsistente },
      h('span', { class: 'ai-card__ic' }, icon('chispa', { size: 26, strokeWidth: 1.9 })),
      h('span', { class: 'ai-card__txt' }, h('strong', {}, 'Pregúntale a Papacito'), h('small', {}, '«¿Qué toca mañana?», «¿Quién debe a quién?»')),
      icon('chevron', { size: 18, strokeWidth: 2.4 })
    )
  );

  const mias = misDocumentos();
  const ent = mias.filter((d) => d.tipo === 'Entrada').length;
  const bil = mias.filter((d) => d.tipo !== 'Entrada').length;
  const pend = checkinsPendientes().length;
  fragment.append(
    section(
      'Lo mío del viaje',
      list(
        fila('museo', 'indigo', 'Mis entradas', ent ? plural(ent, 'entrada', 'entradas') : 'Sin entradas', go('cartera')),
        fila('avion', 'teal', 'Mis billetes', bil ? plural(bil, 'billete o reserva', 'billetes y reservas') : 'Sin billetes', go('cartera')),
        fila('avion', 'orange', 'Hacer el check-in', pend ? pend + (pend === 1 ? ' vuelo pendiente' : ' vuelos pendientes') : 'Todo hecho', abrirCheckins),
        fila('candado', 'tint', 'Seguro', 'Póliza y asistencia 24 h', go('seguro')),
        fila('documentos', 'plum', 'Alojamientos y reservas', plural(n('hospedajes'), 'alojamiento', 'alojamientos'), go('documentos')),
        isAdmin() ? fila('documentos', 'red', 'Todos los documentos', plural(n('documentos'), 'documento', 'documentos') + ' · gestionar (administrador)', go('documentos')) : null
      )
    )
  );

  fragment.append(
    section(
      'Durante el viaje',
      list(
        fila('museo', 'tint', 'Cartera', 'Entradas y billetes', go('cartera')),
        fila('idioma', 'tint', 'Frases útiles', 'Inglés e italiano, sin conexión', go('frases')),
        fila('documentos', 'tint', 'Reservas', plural(n('documentos') + n('hospedajes'), 'documento', 'documentos'), go('documentos')),
        fila('maleta', 'tint', 'Equipaje', check.length ? listos + ' de ' + check.length + ' listos' : 'Sin artículos', go('checklist')),
        fila('reloj', 'tint', 'Recordatorios', 'Avisos y calendario', go('recordatorios'))
      )
    )
  );

  fragment.append(
    section(
      'Guardado',
      list(
        fila('notas', 'tint', 'Notas', 'Privadas, solo tú', go('notas')),
        fila('candado', 'tint', 'Seguro', 'Póliza y asistencia 24 h', go('seguro')),
        fila('enlaces', 'tint', 'Recursos', 'Enlaces y teléfonos', go('enlaces'))
      )
    )
  );

  const user = currentUser();
  fragment.append(
    section(
      'Cuenta y ayuda',
      list(
        row({ iconName: 'ajustes', iconColor: 'gray', title: 'Configuración', sub: 'Viaje, familia y sincronización', chevron: true, onClick: go('ajustes') }),
        row({ iconName: 'info', iconColor: 'tint', title: 'Guía interactiva', sub: 'Repasa la app paso a paso', chevron: true, onClick: () => startTour() }),
        row({ iconName: user ? 'persona' : 'candado', iconColor: user ? 'olive' : 'gray', title: user ? user.email || 'Sesión activa' : 'Iniciar sesión', sub: user ? 'Todo se sincroniza entre dispositivos' : SYNC_ENABLED ? 'Para compartir el viaje con la familia' : 'Solo en este dispositivo', chevron: true, onClick: go('ajustes') })
      )
    )
  );
  return fragment;
}
