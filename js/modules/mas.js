import { h, icon, todayISO, fmtDate } from '../ui.js';
import { list as storeList } from '../store.js';
import { currentUser } from '../sync.js';
import { SYNC_ENABLED } from '../config.js';
import { section, row, list } from './common.js';
import { startTour } from '../tour.js';
import { isAdmin } from '../profiles.js';
import { misDocumentos, detalle } from './cartera.js';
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


  const mias = misDocumentos();
  const ent = mias.filter((d) => d.tipo === 'Entrada').length;
  const bil = mias.filter((d) => d.tipo !== 'Entrada').length;
  const pend = checkinsPendientes().length;
  const admin = isAdmin();
  if (!admin) {
    // Arriba, lo que se abre con prisa: mi próximo viaje y mi próxima entrada.
    const hoy = todayISO();
    const prox = mias.filter((d) => d.fecha && d.fecha >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
    const sigViaje = prox.find((d) => d.tipo !== 'Entrada');
    const sigEntrada = prox.find((d) => d.tipo === 'Entrada');
    const filas = [sigViaje, sigEntrada].filter(Boolean).map((d) => fila(d.tipo === 'Entrada' ? 'museo' : 'avion', d.tipo === 'Entrada' ? 'indigo' : 'teal', d.titulo, [fmtDate(d.fecha), d.hora].filter(Boolean).join(' · '), () => detalle(d)));
    if (filas.length) fragment.append(section('Lo próximo', list(...filas)));
  }
  fragment.append(
    section(
      'Lo mío del viaje',
      list(
        fila('museo', 'indigo', 'Mis entradas', ent ? plural(ent, 'entrada', 'entradas') : 'Sin entradas', go('cartera')),
        fila('avion', 'teal', 'Mis billetes', bil ? plural(bil, 'billete o reserva', 'billetes y reservas') : 'Sin billetes', go('cartera')),
        fila('avion', 'orange', 'Hacer el check-in', pend ? pend + (pend === 1 ? ' vuelo pendiente' : ' vuelos pendientes') : 'Todo hecho', abrirCheckins),
        fila('candado', 'tint', 'Seguro', 'Póliza y asistencia 24 h', go('seguro')),
        fila('documentos', 'plum', 'Reservas y alojamientos', plural(n('documentos') + n('hospedajes'), 'reserva', 'reservas'), go('documentos'))
      )
    )
  );

  fragment.append(
    section(
      'Durante el viaje',
      list(
        fila('idioma', 'tint', 'Frases útiles', 'Inglés e italiano, sin conexión', go('frases')),
        fila('reloj', 'tint', 'Recordatorios', 'Avisos y calendario', go('recordatorios'))
      )
    )
  );

  fragment.append(
    section(
      'Guardado',
      list(
        fila('notas', 'tint', 'Notas', 'Privadas, solo tú', go('notas')),
        admin ? fila('enlaces', 'tint', 'Recursos', 'Enlaces y teléfonos', go('enlaces')) : null
      )
    )
  );

  const user = currentUser();
  fragment.append(
    section(
      admin ? 'Cuenta y ayuda' : 'Mi perfil',
      list(
        row({ iconName: admin ? 'ajustes' : 'persona', iconColor: admin ? 'gray' : 'olive', title: admin ? 'Configuración' : 'Mi perfil', sub: admin ? 'Viaje, familia y sincronización' : 'Contraseña, tema y cerrar sesión', chevron: true, onClick: go('ajustes') }),
        admin ? row({ iconName: user ? 'persona' : 'candado', iconColor: user ? 'olive' : 'gray', title: user ? user.email || 'Sesión activa' : 'Iniciar sesión', sub: user ? 'Todo se sincroniza entre dispositivos' : SYNC_ENABLED ? 'Para compartir el viaje con la familia' : 'Solo en este dispositivo', chevron: true, onClick: go('ajustes') }) : null
      )
    )
  );
  return fragment;
}
