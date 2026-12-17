// Cartera: todas mis entradas y billetes, para abrirlos a pantalla completa.
import { h, fmtDate, currentPerson } from '../ui.js';
import { list as storeList } from '../store.js';
import { section, row, list, empty, badge } from './common.js';
import { openWallet, nombreEntrada } from '../cartera.js';

export const meta = { key: 'cartera', label: 'Cartera', icon: 'candado' };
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

export function render() {
  const docs = misDocumentos();
  if (!docs.length) return empty('candado', 'Aquí aparecerán tus entradas y billetes cuando tengan un archivo y estén asignados a ti.');
  const groups = new Map();
  docs.forEach((d) => {
    const k = d.fecha || 'Sin fecha';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  });
  const fragment = document.createDocumentFragment();
  for (const [fecha, ds] of groups) {
    fragment.append(
      section(
        fecha === 'Sin fecha' ? fecha : fmtDate(fecha),
        list(...ds.map((d) => row({ iconName: d.archivo_tipo === 'pkpass' ? 'candado' : 'documentos', iconColor: 'plum', title: nombreEntrada(d), sub: [d.tipo, d.hora].filter(Boolean).join(' · '), accessory: badge('Pantalla completa', 'sea'), chevron: true, onClick: () => openWallet(docs, d) })))
      )
    );
  }
  return fragment;
}
