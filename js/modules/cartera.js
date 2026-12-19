// Cartera: todas mis entradas y billetes, para abrirlos a pantalla completa.
import { h, icon, fmtDate, currentPerson, openSheet, closeSheet } from '../ui.js';
import { list as storeList } from '../store.js';
import { section, row, list, empty, badge } from './common.js';
import { openWallet, nombreEntrada, diaLabel } from '../cartera.js';
import { esDe, aerolineaDe, checkinUrl, checkinTexto } from '../aerolineas.js';
import { openExternal } from '../platform.js';
import { fichaVuelo, botonCopiar, abrirCheckinCopiando } from '../checkin.js';
import { isAdmin } from '../profiles.js';

export const meta = { key: 'cartera', label: 'Cartera', icon: 'museo' };
export const TIPOS = ['Entrada', 'Vuelo', 'Tren', 'Bus', 'Hotel', 'Alquiler auto'];

// Las entradas son personales (solo las asignadas a mí). Billetes y reservas comunes
// también aparecen si no tienen persona asignada.
export function misDocumentos({ todos = false } = {}) {
  const yo = currentPerson();
  return storeList('documentos')
    .filter((d) => TIPOS.includes(d.tipo) && (todos || (yo && esDe(d, yo))))
    .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || (a.hora || '').localeCompare(b.hora || ''));
}

// Entrada o billete que aún no tiene archivo: se ven sus datos (hora, lugar, reserva)
export function detalle(d) {
  const filas = [
    ['Día', [diaLabel(d.fecha), d.hora].filter(Boolean).join(' · ')],
    ['Lugar', d.ubicacion],
    ['Vuelo', [aerolineaDe(d), d.vuelo].filter(Boolean).join(' ')],
    ['Llegada', d.hora_llegada],
    ['Reserva o número', d.numero],
    ['Pasajeros', d.pasajeros],
    ['Precio', d.precio ? d.precio + ' €' : ''],
    ['Nota', d.nota],
  ].filter(([, v]) => v);
  const url = d.tipo === 'Vuelo' ? checkinUrl(d) : '';
  openSheet({
    title: nombreEntrada(d),
    body: h(
      'div',
      { class: 'docdet' },
      h('p', { class: 'checkins__hint' }, 'El archivo todavía no está subido. Cuando el administrador lo suba, se abrirá aquí a pantalla completa.'),
      d.tipo === 'Vuelo' ? fichaVuelo(d) : null,
      ...filas.filter(([k]) => d.tipo !== 'Vuelo' || !['Día', 'Vuelo', 'Llegada', 'Reserva o número'].includes(k)).map(([k, v]) => h('div', { class: 'docdet__row' }, h('span', {}, k), k === 'Reserva o número' ? h('span', { class: 'ficha__resrow' }, h('b', {}, String(v)), botonCopiar(v, 'número de reserva')) : h('b', {}, String(v)))),
      url ? h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => abrirCheckinCopiando(d, url) }, 'Hacer el check-in · ' + checkinTexto(d)) : null,
      isAdmin() ? h('button', { class: 'btn btn--block btn--outline', type: 'button', onClick: () => { closeSheet(); location.hash = '#/documentos'; } }, 'Gestionar en Reservas (adjuntar, editar, borrar)') : null
    ),
  });
}

export function title() {
  return 'Cartera';
}
export function subtitle() {
  return '';
}

const hoyISO = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

// Lo que toca desde hoy en adelante, en el orden del plan (por día y hora)
export function proximosDocumentos() {
  const hoy = hoyISO();
  return misDocumentos().filter((d) => !d.fecha || d.fecha >= hoy);
}

// Resumen para el botón de Inicio
export function resumen() {
  const docs = proximosDocumentos();
  if (!docs.length) return misDocumentos().length ? 'Días anteriores' : 'Sin entradas';
  const d = docs[0];
  const n = docs.filter((x) => x.fecha === d.fecha).length;
  const dia = diaLabel(d.fecha);
  return (dia ? dia + ' · ' : '') + n + (n === 1 ? ' entrada' : ' entradas');
}

// Abre la cartera a pantalla completa, empezando por lo próximo del plan
export function abrir() {
  const todos = misDocumentos();
  if (!todos.length) {
    location.hash = '#/cartera';
    return;
  }
  const prox = proximosDocumentos();
  const lista = prox.length ? prox : todos;
  // Pantalla completa solo si hay archivos; si no, la lista con los datos de cada entrada.
  if (lista.some((d) => d.archivo)) openWallet(lista, 0);
  else location.hash = '#/cartera';
}

let verTodas = false; // solo el administrador

export function render() {
  if (!isAdmin()) return contenido(misDocumentos(), false);
  const cont = h('div', {});
  const pinta = () => {
    cont.replaceChildren(
      h(
        'div',
        { class: 'tabs tabs--small', style: 'margin:0 16px 12px' },
        h('button', { type: 'button', class: 'tabs__btn' + (!verTodas ? ' tabs__btn--on' : ''), onClick: () => { verTodas = false; pinta(); } }, 'Mías'),
        h('button', { type: 'button', class: 'tabs__btn' + (verTodas ? ' tabs__btn--on' : ''), onClick: () => { verTodas = true; pinta(); } }, 'Todas (administrador)')
      ),
      contenido(misDocumentos({ todos: verTodas }), verTodas)
    );
  };
  pinta();
  return cont;
}

function contenido(todos, deTodos) {
  if (!todos.length) return empty('museo', 'Aquí aparecerán tus entradas y billetes cuando tengan un archivo y estén asignados a ti.');
  const hoy = hoyISO();
  const prox = todos.filter((d) => !d.fecha || d.fecha >= hoy);
  const pasados = todos.filter((d) => d.fecha && d.fecha < hoy);
  const color = (d) => (d.tipo === 'Entrada' ? 'navy' : d.tipo === 'Vuelo' || d.tipo === 'Tren' || d.tipo === 'Bus' ? 'teal' : d.tipo === 'Hotel' ? 'plum' : 'green');
  const grupos = (docs, lista) => {
    const m = new Map();
    docs.forEach((d) => {
      const k = d.fecha || 'Sin fecha';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(d);
    });
    // Tarjetas apiladas como en Wallet: de cada una se ve la franja de arriba
    return [...m].map(([fecha, ds]) =>
      section(
        fecha === 'Sin fecha' ? fecha : diaLabel(fecha),
        h(
          'div',
          { class: 'wstack' },
          ...ds.map((d) =>
            h(
              'button',
              { class: 'wcard wcard--' + color(d), type: 'button', 'aria-label': nombreEntrada(d) + (d.hora ? ', ' + d.hora : '') + '. Abrir a pantalla completa', onClick: () => (d.archivo ? openWallet(lista, d) : detalle(d)) },
              h('span', { class: 'wcard__top' }, h('b', {}, nombreEntrada(d)), d.hora ? h('span', { class: 'wcard__hora' }, d.hora) : null),
              h('span', { class: 'wcard__sub' }, [d.tipo, deTodos ? d.asignado || (d.pasajeros ? d.pasajeros : '') : null, d.archivo_tipo === 'pkpass' ? 'Pase' : null, d.archivo ? null : 'Archivo pendiente'].filter(Boolean).join(' · ')),
              h('span', { class: 'wcard__open' }, icon('museo', { size: 16, strokeWidth: 2 }), d.archivo ? 'Pantalla completa' : 'Ver datos')
            )
          )
        )
      )
    );
  };
  const fragment = document.createDocumentFragment();
  if (!prox.length) fragment.append(empty('museo', 'No tienes nada pendiente desde hoy.'));
  grupos(prox, prox).forEach((s) => fragment.append(s));
  if (pasados.length) {
    fragment.append(h('details', { class: 'more-settings' }, h('summary', {}, 'Días anteriores (' + pasados.length + ')'), ...grupos(pasados, pasados)));
  }
  return fragment;
}
