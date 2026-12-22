// Cartera: todas mis entradas y billetes, para abrirlos a pantalla completa.
import { h, icon, currentPerson, openSheet, closeSheet } from '../ui.js';
import { list as storeList } from '../store.js';
import { section, empty } from './common.js';
import { openWallet, nombreEntrada, diaLabel } from '../cartera.js';
import { esDe, aerolineaDe, checkinUrl, checkinTexto } from '../aerolineas.js';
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
  openSheet({ title: nombreEntrada(d), body: datosDe(d) });
}

// Los datos de una entrada, para la hoja de detalle o para la pantalla completa si falta su archivo.
function datosDe(d, aviso = 'El archivo todavía no está subido. Cuando el administrador lo suba, se abrirá aquí a pantalla completa.') {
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
  const abrirGestion = () => {
    closeSheet();
    location.hash = '#/documentos';
  };
  return h(
    'div',
    { class: 'docdet' },
    h('p', { class: 'checkins__hint' }, aviso),
    d.tipo === 'Vuelo' ? fichaVuelo(d) : null,
    ...filas.filter(([k]) => d.tipo !== 'Vuelo' || !['Día', 'Vuelo', 'Llegada', 'Reserva o número'].includes(k)).map(([k, v]) => h('div', { class: 'docdet__row' }, h('span', {}, k), k === 'Reserva o número' ? h('span', { class: 'ficha__resrow' }, h('b', {}, String(v)), botonCopiar(v, 'número de reserva')) : h('b', {}, String(v)))),
    url ? h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => abrirCheckinCopiando(d, url) }, 'Hacer el check-in · ' + checkinTexto(d)) : null,
    isAdmin() ? h('button', { class: 'btn btn--block btn--outline', type: 'button', onClick: abrirGestion }, 'Gestionar en Reservas (adjuntar, editar, borrar)') : null
  );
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
  const n = proximosDocumentos().length;
  if (n) return n + (n === 1 ? ' guardado' : ' guardados');
  return misDocumentos().length ? 'Días anteriores' : porComprar().length ? 'Por comprar' : 'Sin entradas';
}

// Entradas previstas para el grupo que aún no son de nadie (sin comprar o sin repartir).
function porComprar() {
  const hoy = hoyISO();
  return storeList('documentos').filter((d) => d.tipo === 'Entrada' && !d.asignado && !d.pasajeros && (!d.fecha || d.fecha >= hoy));
}

// Desde Inicio se abre la lista completa: ahí está todo, tenga archivo o no.
export function abrir() {
  location.hash = '#/cartera';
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
  const pendientes = deTodos ? [] : porComprar();
  if (!todos.length && !pendientes.length) return empty('museo', 'Aquí aparecerán tus entradas y billetes cuando estén asignados a ti.');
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
              { class: 'wcard wcard--' + color(d), type: 'button', 'aria-label': nombreEntrada(d) + (d.hora ? ', ' + d.hora : '') + '. Abrir a pantalla completa', onClick: () => (d.archivo ? openWallet(lista, d, datosDe) : detalle(d)) },
              h('span', { class: 'wcard__top' }, h('b', {}, nombreEntrada(d)), d.hora ? h('span', { class: 'wcard__hora' }, d.hora) : null),
              h('span', { class: 'wcard__sub' }, [d.tipo, deTodos ? d.asignado || (d.pasajeros ? d.pasajeros : '') : null, d.archivo_tipo === 'pkpass' ? 'Pase' : null, d.archivo ? null : pendientes.includes(d) ? 'Sin entrada todavía' : 'Archivo pendiente'].filter(Boolean).join(' · ')),
              h('span', { class: 'wcard__open' }, icon('museo', { size: 16, strokeWidth: 2 }), d.archivo ? 'Pantalla completa' : 'Ver datos')
            )
          )
        )
      )
    );
  };
  const fragment = document.createDocumentFragment();
  if (!prox.length) fragment.append(empty('museo', todos.length ? 'No tienes nada pendiente desde hoy.' : 'Todavía no tienes entradas ni billetes a tu nombre.'));
  grupos(prox, prox).forEach((s) => fragment.append(s));
  if (pendientes.length) {
    fragment.append(
      h(
        'details',
        { class: 'more-settings' },
        h('summary', {}, 'Por comprar o asignar (' + pendientes.length + ')'),
        h('p', { class: 'checkins__hint', style: 'margin:0 16px 8px' }, 'Visitas previstas para el grupo que aún no tienen entrada a nombre de nadie.'),
        ...grupos(pendientes, pendientes)
      )
    );
  }
  if (pasados.length) {
    fragment.append(h('details', { class: 'more-settings' }, h('summary', {}, 'Días anteriores (' + pasados.length + ')'), ...grupos(pasados, pasados)));
  }
  return fragment;
}
