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

// Copia un texto al portapapeles; con respaldo para navegadores sin la API moderna.
export function copiarTexto(texto) {
  const viejo = () => {
    const t = document.createElement('textarea');
    t.value = texto;
    t.setAttribute('readonly', '');
    t.style.cssText = 'position:fixed;top:-100px;opacity:0';
    document.body.appendChild(t);
    t.select();
    t.setSelectionRange(0, texto.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    t.remove();
    return ok;
  };
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto).then(() => true, () => viejo());
  return Promise.resolve(viejo());
}

// Botón con contraste para copiar un código de reserva; muestra «Copiado» un momento.
export function botonCopiar(texto, etiqueta = 'código') {
  if (String(texto).includes('***')) return null; // código oculto por privacidad: no hay nada útil que copiar
  const lbl = h('span', {}, 'Copiar');
  const b = h(
    'button',
    {
      class: 'copybtn',
      type: 'button',
      'aria-label': 'Copiar ' + etiqueta + ' ' + texto,
      onClick: (e) => {
        e.stopPropagation();
        copiarTexto(String(texto)).then((ok) => {
          if (!ok) return void toast('No se pudo copiar', 'error');
          b.classList.add('copybtn--ok');
          b.replaceChildren(icon('check', { size: 15, strokeWidth: 2.6 }), h('span', {}, 'Copiado'));
          toast(texto + ' copiado', 'success');
          setTimeout(() => { b.classList.remove('copybtn--ok'); b.replaceChildren(icon('copiar', { size: 15, strokeWidth: 2.2 }), lbl); }, 1800);
        });
      },
    },
    icon('copiar', { size: 15, strokeWidth: 2.2 }),
    lbl
  );
  return b;
}

// Abre el check-in copiando antes el código de reserva, para pegarlo sin volver a la app.
export function abrirCheckinCopiando(d, url) {
  if (d.numero && !String(d.numero).includes('***')) copiarTexto(String(d.numero)).then((ok) => ok && toast('Código ' + d.numero + ' copiado: pégalo en la aerolínea', 'success'));
  openExternal(url);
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
    h(
      'div',
      { class: 'ficha__grid' },
      ...filas.map(([k, v]) =>
        k === 'Reserva'
          ? h('div', { class: 'ficha__res' }, h('small', {}, k), h('span', { class: 'ficha__resrow' }, h('b', { class: 'ficha__code' }, String(v)), botonCopiar(v, 'código de reserva')))
          : h('div', {}, h('small', {}, k), h('b', {}, String(v)))
      )
    )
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
            url ? h('button', { class: 'btn btn--primary btn--small', type: 'button', onClick: () => abrirCheckinCopiando(d, url) }, icon('avion', { size: 16, strokeWidth: 2 }), 'Hacer el check-in') : null,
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
