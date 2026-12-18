// Check-in: lista de vuelos míos que aún no tienen el check-in hecho, con el enlace de la aerolínea.
import { h, icon, toast, openSheet, closeSheet, currentPerson } from './ui.js';
import { list as storeList, save } from './store.js';
import { esDe, aerolineaDe, checkinUrl, checkinTexto, ESTILO_AEROLINEA } from './aerolineas.js';
import { openExternal } from './platform.js';
import { diaLabel } from './cartera.js';

const hoyISO = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

// Vuelos míos, desde hoy, sin check-in hecho
export function checkinsPendientes() {
  const yo = currentPerson();
  const hoy = hoyISO();
  return storeList('documentos')
    .filter((d) => d.tipo === 'Vuelo' && !d.checkin_hecho && yo && esDe(d, yo) && (!d.fecha || d.fecha >= hoy))
    .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || (a.hora || '').localeCompare(b.hora || ''));
}

// Sello de la aerolínea: nombre y código con sus colores
export function aerolineaChip(d) {
  const n = aerolineaDe(d);
  if (!n) return null;
  const e = ESTILO_AEROLINEA[n] || { bg: '#4b5563', fg: '#fff', code: '' };
  if (e.logo) {
    return h('span', { class: 'aero-logo', style: 'background:' + e.bg, title: n }, h('img', { src: e.logo, alt: n, height: 26 }), h('b', { style: 'color:' + e.fg }, e.code));
  }
  return h('span', { class: 'aero-chip', style: 'background:' + e.bg + ';color:' + e.fg }, h('b', {}, e.code || icon('avion', { size: 14 })), n);
}

// Ficha clara de un vuelo: aerolínea, reserva, número de vuelo y horario
export function fichaVuelo(d) {
  const filas = [
    ['Reserva', d.numero],
    ['Vuelo', d.vuelo],
    ['Sale', [diaLabel(d.fecha), d.hora].filter(Boolean).join(' · ')],
    ['Llega', d.hora_llegada],
  ].filter(([, v]) => v);
  return h(
    'div',
    { class: 'ficha' },
    aerolineaChip(d),
    h('div', { class: 'ficha__grid' }, ...filas.map(([k, v]) => h('div', {}, h('small', {}, k), h('b', { class: k === 'Reserva' ? 'ficha__code' : '' }, String(v)))))
  );
}

export function abrirCheckins() {
  const body = h('div', { class: 'checkins' });
  const pintar = () => {
    const pend = checkinsPendientes();
    if (!pend.length) {
      body.replaceChildren(h('div', { class: 'allgood' }, h('span', {}, '✅'), h('b', {}, 'Todos los check-in hechos'), h('small', {}, 'No te queda ningún vuelo por registrar.')));
      return;
    }
    body.replaceChildren(
      h('p', { class: 'checkins__hint' }, 'Vuelos con el check-in pendiente. Abre el de la aerolínea y, al terminar, márcalo como hecho.'),
      ...pend.map((d) => {
        const url = checkinUrl(d);
        return h(
          'div',
          { class: 'checkin' },
          h('div', { class: 'checkin__top' }, h('b', {}, d.titulo)),
          fichaVuelo(d),
          url ? h('small', { class: 'checkin__sub' }, checkinTexto(d)) : null,
          h(
            'div',
            { class: 'checkin__btns' },
            url ? h('button', { class: 'btn btn--primary btn--small', type: 'button', onClick: () => openExternal(url) }, icon('avion', { size: 16, strokeWidth: 2 }), 'Hacer el check-in') : null,
            h(
              'button',
              {
                class: 'btn btn--small btn--outline',
                type: 'button',
                onClick: async () => {
                  await save('documentos', { ...d, checkin_hecho: true });
                  toast('Check-in marcado como hecho', 'success');
                  pintar();
                },
              },
              'Ya lo hice'
            )
          )
        );
      })
    );
  };
  pintar();
  openSheet({ title: 'Check-in', body, trailing: h('button', { class: 'nav-btn nav-btn--strong', type: 'button', onClick: () => closeSheet() }, 'Cerrar') });
}
