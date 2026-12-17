// Cartera: todas mis entradas y billetes, para abrirlos a pantalla completa.
import { h, fmtDate, currentPerson } from '../ui.js';
import { list as storeList } from '../store.js';
import { section, row, list, empty, badge } from './common.js';
import { openWallet, nombreEntrada, diaLabel } from '../cartera.js';

export const meta = { key: 'cartera', label: 'Cartera', icon: 'museo' };
export const TIPOS = ['Entrada', 'Vuelo', 'Tren', 'Hotel', 'Alquiler auto'];

// Las entradas son personales (solo las asignadas a mí). Billetes y reservas comunes
// también aparecen si no tienen persona asignada.
export function misDocumentos() {
  const yo = currentPerson();
  return storeList('documentos')
    .filter((d) => d.archivo && TIPOS.includes(d.tipo) && yo && (d.asignado === yo || (!d.asignado && d.tipo !== 'Entrada')))
    .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || (a.hora || '').localeCompare(b.hora || ''));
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
  openWallet(prox.length ? prox : todos, 0);
}

export function render() {
  const todos = misDocumentos();
  if (!todos.length) return empty('museo', 'Aquí aparecerán tus entradas y billetes cuando tengan un archivo y estén asignados a ti.');
  const hoy = hoyISO();
  const prox = todos.filter((d) => !d.fecha || d.fecha >= hoy);
  const pasados = todos.filter((d) => d.fecha && d.fecha < hoy);
  const grupos = (docs, lista) => {
    const m = new Map();
    docs.forEach((d) => {
      const k = d.fecha || 'Sin fecha';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(d);
    });
    return [...m].map(([fecha, ds]) =>
      section(
        fecha === 'Sin fecha' ? fecha : diaLabel(fecha),
        list(...ds.map((d) => row({ iconName: d.archivo_tipo === 'pkpass' ? 'candado' : 'documentos', iconColor: 'plum', title: nombreEntrada(d), sub: [d.tipo, d.hora].filter(Boolean).join(' · '), accessory: badge('Pantalla completa', 'sea'), chevron: true, onClick: () => openWallet(lista, d) })))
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
