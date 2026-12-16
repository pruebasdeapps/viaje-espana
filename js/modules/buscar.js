import { h, icon, openSheet, exitOverlay, fmtDate, fmtMoney } from '../ui.js';
import { list as storeList } from '../store.js';
import { baseOf } from './gastos.js';
import { openDay } from './itinerario.js';
import { get as getSetting } from '../settings.js';

const SOURCES = [
  {
    key: 'itinerario',
    label: 'Itinerario',
    icon: 'calendario',
    color: 'sea',
    text: (x) => [x.titulo, x.lugar, x.direccion, x.nota, x.categoria],
    title: (x) => x.titulo,
    sub: (x) => [fmtDate(x.fecha), x.hora, x.lugar].filter(Boolean).join(' · '),
    go: (x) => openDay(x.fecha),
  },
  {
    key: 'lugares',
    label: 'Lugares',
    icon: 'lugares',
    color: 'coral',
    text: (x) => [x.nombre, x.ciudad, x.categoria, x.direccion, x.nota],
    title: (x) => x.nombre,
    sub: (x) => [x.categoria, x.ciudad].filter(Boolean).join(' · '),
    go: () => (location.hash = '#/lugares'),
  },
  {
    key: 'gastos',
    label: 'Gastos',
    icon: 'euro',
    color: 'olive',
    text: (x) => [x.descripcion, x.categoria, x.pagado_por, x.nota],
    title: (x) => x.descripcion,
    sub: (x) => [fmtDate(x.fecha), x.pagado_por, fmtMoney(baseOf(x), getSetting('currency'))].filter(Boolean).join(' · '),
    go: () => (location.hash = '#/gastos'),
  },
  {
    key: 'documentos',
    label: 'Reservas',
    icon: 'documentos',
    color: 'plum',
    text: (x) => [x.titulo, x.tipo, x.numero, x.ubicacion, x.asignado, x.nota],
    title: (x) => x.titulo,
    sub: (x) => [x.tipo, x.numero ? 'Ref ' + x.numero : '', fmtDate(x.fecha)].filter(Boolean).join(' · '),
    go: () => (location.hash = '#/documentos'),
  },
  {
    key: 'hospedajes',
    label: 'Hospedaje',
    icon: 'casa',
    color: 'teal',
    text: (x) => [x.nombre, x.ciudad, x.direccion, x.nota],
    title: (x) => x.nombre,
    sub: (x) => [x.ciudad, [x.fecha_in, x.fecha_out].filter(Boolean).map(fmtDate).join(' → ')].filter(Boolean).join(' · '),
    go: () => (location.hash = '#/hospedajes'),
  },
  {
    key: 'checklist',
    label: 'Equipaje',
    icon: 'maleta',
    color: 'sun',
    text: (x) => [x.titulo, x.categoria, x.asignado],
    title: (x) => (x.hecho ? '✓ ' : '') + x.titulo,
    sub: (x) => [x.categoria, x.asignado].filter(Boolean).join(' · '),
    go: () => (location.hash = '#/checklist'),
  },
  {
    key: 'notas',
    label: 'Notas',
    icon: 'notas',
    color: 'rose',
    text: (x) => [x.titulo, x.contenido],
    title: (x) => x.titulo,
    sub: (x) => fmtDate(x.fecha),
    go: () => (location.hash = '#/notas'),
  },
  {
    key: 'enlaces',
    label: 'Recursos',
    icon: 'enlaces',
    color: 'sea',
    text: (x) => [x.titulo, x.url, x.nota],
    title: (x) => x.titulo,
    sub: (x) => x.nota || x.url,
    go: () => (location.hash = '#/enlaces'),
  },
];

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function openSearch() {
  const input = h('input', { type: 'search', class: 'search', placeholder: 'Buscar actividades, lugares, gastos…', enterkeyhint: 'search', autocomplete: 'off' });
  const results = h('div', { class: 'search-results' });
  let sheet;

  const run = () => {
    const q = norm(input.value.trim());
    results.replaceChildren();
    if (q.length < 2) {
      results.append(
        h(
          'div',
          { class: 'search-hint' },
          icon('buscar', { size: 30, strokeWidth: 1.6 }),
          h('p', {}, 'Escribe al menos 2 letras. Busco en todo el viaje: itinerario, lugares, gastos, reservas, hospedaje, equipaje, notas y recursos.')
        )
      );
      return;
    }
    const terms = q.split(/\s+/).filter(Boolean);
    let total = 0;
    for (const src of SOURCES) {
      const hits = storeList(src.key).filter((x) => {
        if (src.key === 'notas' && x.autor && x.autor !== getSetting('currentPerson')) return false;
        const hay = norm(src.text(x).filter(Boolean).join(' '));
        return terms.every((t) => hay.includes(t));
      });
      if (!hits.length) continue;
      total += hits.length;
      results.append(h('div', { class: 'section__header' }, src.label + ' · ' + hits.length));
      const listEl = h('div', { class: 'list' });
      for (const x of hits.slice(0, 20)) {
        listEl.append(
          h(
            'button',
            {
              class: 'row row--link row--btn',
              type: 'button',
              onClick: () => {
                exitOverlay(sheet._overlay);
                setTimeout(() => src.go(x), 60);
              },
            },
            h('span', { class: 'row__icon row__icon--' + src.color }, icon(src.icon, { size: 19, strokeWidth: 2 })),
            h('div', { class: 'row__main' }, h('div', { class: 'row__title' }, src.title(x) || '—'), h('div', { class: 'row__sub' }, src.sub(x) || '')),
            h('span', { class: 'row__chevron' }, icon('chevron', { size: 17, strokeWidth: 2.4 }))
          )
        );
      }
      results.append(listEl);
    }
    if (!total) results.append(h('div', { class: 'search-hint' }, h('p', {}, 'Sin resultados para «' + input.value.trim() + '».')));
  };

  input.addEventListener('input', run);
  run();
  sheet = openSheet({
    title: 'Buscar',
    body: h('div', { class: 'search-sheet' }, h('div', { class: 'search-wrap' }, input), results),
    leading: h('button', { class: 'nav-btn', type: 'button', onClick: () => exitOverlay(sheet._overlay) }, 'Cerrar'),
  });
  sheet.classList.add('sheet--tall');
  setTimeout(() => input.focus(), 150);
}
