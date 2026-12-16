import { h, fmtDateLong, fmtDate, todayISO, icon } from '../ui.js';
import { openExternal, telUrl } from '../platform.js';
import { list as storeList } from '../store.js';
import { get as getSetting } from '../settings.js';
import { section, row, list } from './common.js';
import { budgetCard, myBudget } from './presupuesto.js';
import { allReminders, reminderRow } from './recordatorios.js';
import { openDay } from './itinerario.js';
import { openArchivo, archivoLabel } from './documentos.js';
import { current as seguroActual } from './seguro.js';
import { open as openAsistente } from './asistente.js';
import { forecast, resolveCoords, cityForMoment, tempAdvice } from '../weather.js';
import { CITY_COUNTRY } from '../geo.js';

export const meta = { key: 'hoy', label: 'Inicio', icon: 'inicio' };

export function subtitle() {
  const d = fmtDateLong(todayISO());
  return d.charAt(0).toUpperCase() + d.slice(1);
}

function timeToMinutes(t) {
  if (!t) return 9999;
  const [hh, mm] = t.split(':').map(Number);
  return (hh || 0) * 60 + (mm || 0);
}

function daysBetween(a, b) {
  const d1 = new Date(a + 'T00:00:00');
  const d2 = new Date(b + 'T00:00:00');
  const utc = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(d1) - utc(d2)) / 86400000);
}

function cityFromText(text) {
  if (!text) return null;
  for (const city of Object.keys(CITY_COUNTRY)) if (text.includes(city)) return city;
  return null;
}

function relTime(it, hoy, nowMin) {
  if (it.fecha === hoy) {
    if (!it.hora) return 'hoy';
    const m = timeToMinutes(it.hora) - nowMin;
    if (m <= 0) return 'ahora';
    if (m < 60) return 'en ' + m + ' min';
    return 'en ' + Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '');
  }
  const d = daysBetween(it.fecha, hoy);
  if (d === 1) return 'mañana';
  return 'en ' + d + ' días';
}

function agendaSection(deHoy, siguiente, nowMin) {
  if (!deHoy.length) {
    return section('Agenda de hoy', h('div', { class: 'list' }, row({ iconName: 'sol', iconColor: 'sun', title: 'Día libre', sub: 'Sin actividades programadas' })));
  }
  return section(
    'Agenda de hoy',
    h(
      'div',
      { class: 'timeline' },
      ...deHoy.map((it) => {
        const isNext = siguiente && siguiente.id === it.id;
        const past = it.hora && timeToMinutes(it.hora) < nowMin && !isNext;
        return h(
          'div',
          {
            class: 'tl' + (isNext ? ' tl--next' : '') + (it.hecho ? ' tl--done' : '') + (past ? ' tl--past' : ''),
            role: 'button',
            tabindex: '0',
            onClick: () => openDay(it.fecha),
          },
          h('span', { class: 'tl__time' }, it.hora || '—'),
          h('span', { class: 'tl__dot' }),
          h(
            'div',
            { class: 'tl__card' },
            h('div', { class: 'tl__title' }, it.titulo),
            it.lugar ? h('div', { class: 'tl__sub' }, it.lugar) : null,
            isNext && it.hora ? h('span', { class: 'badge badge--coral' }, relTime(it, it.fecha, nowMin)) : null
          )
        );
      })
    )
  );
}

function entradasSection(entradasHoy) {
  return section(
    'Entradas de hoy',
    list(
      ...entradasHoy.map((d) =>
        row({
          iconName: d.archivo_tipo === 'pkpass' ? 'candado' : 'documentos',
          iconColor: 'plum',
          title: d.titulo,
          sub: [d.tipo, d.hora].filter(Boolean).join(' · ') || null,
          detail: d.archivo ? archivoLabel(d.archivo_tipo) : '',
          chevron: true,
          onClick: () => (d.archivo ? openArchivo(d) : (location.hash = '#/documentos')),
        })
      )
    )
  );
}


const DAY = 86400000;
const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

// ---- Barra «Busca o pregúntale a Papacito»
function askBar() {
  return h(
    'button',
    { class: 'askbar', type: 'button', onClick: openAsistente },
    h('span', { class: 'askbar__ic' }, icon('chispa', { size: 20, strokeWidth: 2 })),
    h('span', { class: 'askbar__txt' }, 'Busca o pregúntale a Papacito…'),
    icon('buscar', { size: 18, strokeWidth: 2 })
  );
}

// ---- Tarjeta del día
function heroCard({ phase, tripStart, tripEnd, hoy }) {
  const name = getSetting('tripName') || 'Nuestro viaje';
  let big;
  let label;
  let pct = 0;
  if (phase === 'before' && tripStart) {
    const days = daysBetween(tripStart, hoy);
    big = String(days);
    label = days === 1 ? 'día para el viaje' : 'días para el viaje';
  } else if (phase === 'during') {
    const total = daysBetween(tripEnd, tripStart) + 1;
    const n = daysBetween(hoy, tripStart) + 1;
    big = 'Día ' + n + ' de ' + total;
    label = fmtDateLong(hoy);
    pct = Math.min(100, Math.round((n / total) * 100));
  } else if (phase === 'after') {
    big = '¡Listo!';
    label = 'Viaje completado';
    pct = 100;
  } else {
    big = name;
    label = 'Añade las fechas para empezar la cuenta atrás';
  }
  return h(
    'div',
    { class: 'hero-card hero-card--' + phase },
    h('span', { class: 'hero-card__eyebrow' }, phase === 'empty' ? 'Tu viaje' : name),
    h('div', { class: 'hero-card__big' }, big),
    h('div', { class: 'hero-card__label' }, label),
    tripStart && tripEnd ? h('div', { class: 'hero-card__dates' }, icon('calendario', { size: 15, strokeWidth: 2 }), h('span', {}, fmtDate(tripStart) + ' → ' + fmtDate(tripEnd))) : null,
    phase === 'during' || phase === 'after' ? h('div', { class: 'hero-card__bar' }, h('span', { style: { width: pct + '%' } })) : null,
    h('a', { class: 'btn btn--block hero-card__btn', href: '#/itinerario' }, icon('calendario', { size: 18, strokeWidth: 2 }), 'Ver plan del día')
  );
}

// ---- Tiempo: hoy y mañana (Open-Meteo), con mensajes por franjas de temperatura
function wxCol(label, el) {
  return h('div', { class: 'wx__col' }, h('small', {}, label), el);
}
function weatherCard(ciudad, hoy) {
  const hoyBox = h('div', { class: 'wx__body' }, h('span', { class: 'wx__t' }, '—'));
  const manBox = h('div', { class: 'wx__body' }, h('span', { class: 'wx__t' }, '—'));
  const card = h('div', { class: 'wx' }, h('div', { class: 'wx__head' }, h('b', {}, (ciudad || 'Tu destino')), h('small', {}, 'Tiempo')), h('div', { class: 'wx__cols' }, wxCol('Hoy', hoyBox), wxCol('Mañana', manBox)));
  const paint = (box, w) => {
    if (!w) {
      box.replaceChildren(h('span', { class: 'wx__msg' }, navigator.onLine ? 'Sin previsión aún' : 'Se actualiza al tener conexión'));
      return;
    }
    const adv = tempAdvice(w.tmin);
    box.replaceChildren(
      h('div', { class: 'wx__line' }, icon(w.ico, { size: 22, strokeWidth: 1.8 }), h('span', { class: 'wx__t' }, Math.round(w.tmax) + '°'), h('span', { class: 'wx__min' }, '/ ' + Math.round(w.tmin) + '°')),
      h('span', { class: 'wx__msg wx__msg--' + adv.level }, adv.text)
    );
  };
  resolveCoords(ciudad)
    .then((c) => {
      if (!c) return Promise.all([null, null]);
      return Promise.all([forecast(c.lat, c.lng, hoy), forecast(c.lat, c.lng, addDays(hoy, 1))]);
    })
    .then(([a, b]) => {
      paint(hoyBox, a);
      paint(manBox, b);
    })
    .catch(() => {
      paint(hoyBox, null);
      paint(manBox, null);
    });
  return card;
}

// ---- Lo que necesito ahora (aeropuerto, estación, emergencias)
function nowTiles() {
  const hoy = todayISO();
  const docs = storeList('documentos').filter((d) => d.tipo === 'Vuelo' || d.tipo === 'Tren');
  const proximo = docs.filter((d) => d.fecha && d.fecha >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')))[0] || docs.find((d) => d.archivo);
  const s = seguroActual();
  const tile = (ic, color, titulo, sub, fn) =>
    h('button', { class: 'now__tile', type: 'button', onClick: fn }, h('span', { class: 'now__ic qa__ic--' + color }, icon(ic, { size: 22, strokeWidth: 2 })), h('b', {}, titulo), h('small', {}, sub));
  return section(
    'Lo que necesito ahora',
    h(
      'div',
      { class: 'now' },
      tile('documentos', 'plum', 'Billete', proximo ? (proximo.archivo ? archivoLabel(proximo.archivo_tipo) : proximo.titulo) : 'Añádelo', () => (proximo && proximo.archivo ? openArchivo(proximo) : (location.hash = '#/documentos'))),
      tile('candado', 'coral', 'Seguro', s ? 'Ficha' : 'Rellénalo', () => (location.hash = '#/seguro')),
      tile('telefono', 'sea', 'Asistencia', s && s.telefono ? 'Llamar 24 h' : 'Añade el teléfono', () => (s && s.telefono ? openExternal(telUrl(s.telefono)) : (location.hash = '#/seguro')))
    )
  );
}

// ---- Primeros pasos (la app arranca vacía)
function setupCard(hoyTieneViaje) {
  const steps = [
    { done: Boolean(getSetting('tripStart') && getSetting('tripEnd')), t: 'Crear el viaje', s: 'En Más: nombre y fechas', go: '#/mas' },
    { done: Boolean(seguroActual()), t: 'Datos del seguro', s: 'Póliza y teléfono de asistencia', go: '#/seguro' },
    { done: storeList('documentos').length > 0, t: 'Primera reserva', s: 'Un billete, hotel o entrada', go: '#/documentos' },
    { done: Boolean(myBudget()), t: 'Tu presupuesto', s: 'Total y por día', go: '#/gastos' },
  ];
  const n = steps.filter((x) => x.done).length;
  if (n === steps.length) return null;
  const nextStep = steps.find((x) => !x.done);
  return h(
    'details',
    { class: 'setup', open: n === 0 },
    h('summary', { class: 'setup__head' }, h('small', {}, n + ' de ' + steps.length + ' pasos · toca para ver'), h('b', {}, n === 0 ? 'Prepara el viaje' : 'Siguiente: ' + nextStep.t), h('div', { class: 'setup__bar' }, ...steps.map((x) => h('i', { class: x.done ? 'on' : '' })))),
    h(
      'div',
      { class: 'list' },
      ...steps.map((x, i) =>
        row({ leading: h('span', { class: 'setup__n' + (x.done ? ' setup__n--done' : '') }, x.done ? icon('check', { size: 15, strokeWidth: 3 }) : String(i + 1)), title: x.t, sub: x.s, chevron: true, onClick: () => (location.hash = x.go) })
      )
    )
  );
}

export function title() {
  const p = getSetting('currentPerson');
  const hr = new Date().getHours();
  const saludo = hr < 13 ? 'Buenos días' : hr < 20 ? 'Buenas tardes' : 'Buenas noches';
  return p ? saludo + ', ' + p : saludo;
}

export function render() {
  const hoy = todayISO();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const itinerario = storeList('itinerario');
  const fechas = itinerario.map((i) => i.fecha).filter(Boolean).sort();
  const tripStart = getSetting('tripStart') || fechas[0] || null;
  const tripEnd = getSetting('tripEnd') || (fechas.length ? fechas[fechas.length - 1] : tripStart);
  const phase = !tripStart ? 'empty' : hoy < tripStart ? 'before' : tripEnd && hoy > tripEnd ? 'after' : 'during';

  const deHoy = itinerario.filter((i) => i.fecha === hoy).sort((a, b) => timeToMinutes(a.hora) - timeToMinutes(b.hora));
  const proximas = itinerario.filter((i) => i.fecha && i.fecha > hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  const siguiente = deHoy.find((i) => !i.hecho && timeToMinutes(i.hora) >= nowMin) || proximas[0] || null;
  const entradasHoy = storeList('documentos').filter((d) => d.fecha === hoy && d.tipo === 'Entrada');

  const ciudad = phase === 'during' ? cityForMoment(hoy, nowMin) : getSetting('homeCity') || 'Lima';

  const fragment = h('div', {});
  fragment.append(askBar());
  fragment.append(weatherCard(ciudad, hoy));
  if (phase !== 'empty') fragment.append(heroCard({ phase, tripStart, tripEnd, hoy }));
  const setup = setupCard();
  if (setup) fragment.append(setup);
  fragment.append(nowTiles());

  if (phase === 'during' && deHoy.length) fragment.append(agendaSection(deHoy, siguiente, nowMin));
  if (entradasHoy.length) fragment.append(entradasSection(entradasHoy));

  const prox = allReminders().filter((r) => r.alert.getTime() - Date.now() < 48 * 3600000).slice(0, 3);
  if (prox.length) fragment.append(section('Próximos avisos', list(...prox.map((r) => reminderRow(r, { compact: true }))), null, { label: 'Ver todos', onClick: () => (location.hash = '#/recordatorios') }));
  const bc = budgetCard({ compact: true });
  if (bc) fragment.append(h('section', { class: 'section' }, bc));
  return fragment;
}
