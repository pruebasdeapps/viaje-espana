import { h, fmtDateLong, fmtDate, todayISO, icon, actionSheet, onViewCleanup } from '../ui.js';
import { openExternal, telUrl, directionsUrl, isIOS } from '../platform.js';
import { list as storeList } from '../store.js';
import { get as getSetting } from '../settings.js';
import { section, row, list } from './common.js';
import { budgetCard, myBudget, openBudgetForm } from './presupuesto.js';
import { allReminders, reminderRow } from './recordatorios.js';
import { openDay } from './itinerario.js';
import { openArchivo, archivoLabel } from './documentos.js';
import { current as seguroActual } from './seguro.js';
import { abrirCheckins, checkinsPendientes } from '../checkin.js';
import { forecast, resolveCoords, cityForMoment, tempAdvice } from '../weather.js';
import { CITY_COUNTRY } from '../geo.js';
import { openWallet, nombreEntrada, diaLabel } from '../cartera.js';
import { titulo as tituloSaludo, subtitulo as subtituloSaludo } from '../saludo.js';
import * as carteraMod from './cartera.js';
import { esDe } from '../aerolineas.js';
const detalleBillete = (d) => carteraMod.detalle(d);

export const meta = { key: 'hoy', label: 'Inicio', icon: 'inicio' };

export function subtitle() {
  return subtituloSaludo();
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
  const nombre = nombreEntrada;
  return section(
    'Entradas de hoy',
    h(
      'div',
      { class: 'entradas' },
      ...entradasHoy.map((d) =>
        h(
          'button',
          { class: 'entrada-btn', type: 'button', onClick: () => (d.archivo ? openWallet(entradasHoy, d) : (location.hash = '#/documentos')) },
          h('span', { class: 'entrada-btn__ic' }, icon(d.archivo_tipo === 'pkpass' ? 'candado' : 'documentos', { size: 20, strokeWidth: 2 })),
          h('span', { class: 'entrada-btn__txt' }, h('b', {}, nombre(d)), h('small', {}, [d.hora, d.archivo ? 'Se abre sin conexión' : 'Sin archivo adjunto'].filter(Boolean).join(' · ')))
        )
      )
    ),
    null,
    { label: 'Ver cartera', onClick: () => (location.hash = '#/cartera') }
  );
}


const DAY = 86400000;
const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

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

// ---- Lo siguiente: la próxima actividad del plan, con su entrada y cómo llegar
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bentrada(s)?\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// La entrada de la actividad: mismo día y nombre parecido (por título o lugar)
function entradaDe(act) {
  const claves = [norm(act.titulo), norm(act.lugar)].filter((k) => k.length >= 3);
  return carteraMod.misDocumentos().filter((d) => d.tipo === 'Entrada' && d.fecha === act.fecha).filter((d) => {
    const n = norm(d.titulo);
    return n.length >= 3 && claves.some((k) => k.includes(n) || n.includes(k));
  });
}
function faltan(min) {
  if (min <= 0) return 'Ahora';
  if (min < 60) return 'En ' + min + ' min';
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return 'En ' + hh + ' h' + (mm ? ' ' + mm + ' min' : '');
}
function nextCard({ act, hoy, nowMin, phase, tripStart, tripEnd }) {
  const hoyDia = act.fecha === hoy;
  const diff = hoyDia && act.hora ? timeToMinutes(act.hora) - nowMin : null;
  const cuando = diff != null && diff <= 180 ? faltan(diff) : null;
  const lugar = act.lugar || act.direccion || '';
  const place = { nombre: act.lugar, direccion: act.direccion, lat: act.lat, lng: act.lng };
  const ents = entradaDe(act);
  const total = phase === 'during' && tripStart && tripEnd ? daysBetween(tripEnd, tripStart) + 1 : 0;
  const n = total ? daysBetween(hoy, tripStart) + 1 : 0;
  return h(
    'div',
    { class: 'next-card' },
    h('span', { class: 'next-card__eyebrow' }, 'Lo siguiente · ' + (hoyDia ? 'hoy' : diaLabel(act.fecha).toLowerCase()) + (total ? ' · día ' + n + ' de ' + total : '')),
    h('div', { class: 'next-card__title' }, act.titulo),
    h('div', { class: 'next-card__meta' }, [act.hora, lugar].filter(Boolean).join(' · ')),
    cuando ? h('div', { class: 'next-card__when' }, icon('reloj', { size: 16, strokeWidth: 2.2 }), cuando) : null,
    h(
      'div',
      { class: 'next-card__btns' },
      ents.length ? h('button', { class: 'btn btn--primary', type: 'button', onClick: () => openWallet(ents, ents[0]) }, icon('museo', { size: 18, strokeWidth: 2 }), 'Abrir entrada') : null,
      lugar || act.lat ? h('button', { class: 'btn', type: 'button', onClick: () => openExternal(directionsUrl(place)) }, icon('navegar', { size: 18, strokeWidth: 2 }), 'Cómo llegar') : null,
      h('button', { class: 'btn', type: 'button', onClick: () => (location.hash = '#/itinerario') }, icon('calendario', { size: 18, strokeWidth: 2 }), 'Plan')
    )
  );
}

// ---- Tiempo: hoy y mañana (Open-Meteo), con mensajes por franjas de temperatura
function wxCol(label, el) {
  return h('div', { class: 'wx__col' }, h('small', {}, label), el);
}
function weatherCard(ciudad, hoy) {
  const tEl = h('span', { class: 'wx2__t' }, '—');
  const mmEl = h('span', { class: 'wx2__mm' });
  const msgEl = h('div', { class: 'wx2__msg' }, navigator.onLine ? 'Cargando el tiempo…' : 'Se actualiza al tener conexión');
  const icoEl = h('span', { class: 'wx2__ico' });
  const manEl = h('span', { class: 'wx2__man' }, '—');
  let coords = null;
  // Al tocarlo: previsión completa en la app del tiempo del móvil (iPhone) o en Google (todos)
  const abrirTiempo = () => {
    const nombre = ciudad || 'Tu destino';
    const items = [];
    if (isIOS()) {
      const q = coords ? '?city=' + encodeURIComponent(nombre) + '&lat=' + coords.lat + '&lng=' + coords.lng : '';
      items.push({ icon: 'sol', label: 'Abrir la app del Tiempo', onClick: () => { location.href = 'weather://' + q; } });
    }
    items.push({ icon: 'idioma', label: 'Previsión completa de ' + nombre, onClick: () => openExternal('https://www.google.com/search?q=' + encodeURIComponent('tiempo ' + nombre)) });
    actionSheet({ title: 'Previsión de ' + nombre, items });
  };
  const card = h(
    'button',
    { class: 'wx2 wx2--warm', type: 'button', 'aria-label': 'Tiempo en ' + (ciudad || 'tu destino') + '. Ver previsión completa', onClick: abrirTiempo },
    h(
      'div',
      { class: 'wx2__main' },
      h(
        'div',
        { class: 'wx2__body' },
        h('div', { class: 'wx2__city' }, icon('lugares', { size: 17, strokeWidth: 2.2 }), h('b', {}, ciudad || 'Tu destino'), icon('chevron', { size: 15, strokeWidth: 2.4 })),
        h('div', { class: 'wx2__row' }, tEl, mmEl),
        msgEl
      ),
      icoEl
    ),
    h('div', { class: 'wx2__strip' }, h('span', {}, 'Mañana'), manEl)
  );
  const paint = (a, b) => {
    card.classList.toggle('wx2--empty', !a);
    if (!a) {
      tEl.textContent = '—';
      mmEl.textContent = '';
      icoEl.replaceChildren();
      msgEl.textContent = navigator.onLine ? 'Sin previsión aún' : 'Se actualiza al tener conexión';
    } else {
      tEl.textContent = Math.round(a.tmax) + '°';
      mmEl.textContent = 'Máx ' + Math.round(a.tmax) + '° · Mín ' + Math.round(a.tmin) + '°';
      icoEl.replaceChildren(icon(a.ico, { size: 66, strokeWidth: 1.6 }));
      msgEl.textContent = tempAdvice(a.tmin).text;
      card.classList.toggle('wx2--cool', a.tmax < 18);
      card.classList.toggle('wx2--warm', a.tmax >= 18);
    }
    manEl.replaceChildren(...(b ? [icon(b.ico, { size: 17, strokeWidth: 2 }), document.createTextNode(Math.round(b.tmax) + '°')] : [document.createTextNode('—')]));
  };
  // Se actualiza sola: al abrir, al recuperar wifi o datos, y cada media hora mientras está a la vista.
  let vivo = true;
  const cargar = () =>
    resolveCoords(ciudad)
      .then((c) => {
        coords = c;
        if (!c) return [null, null];
        return Promise.all([forecast(c.lat, c.lng, hoy), forecast(c.lat, c.lng, addDays(hoy, 1))]);
      })
      .then(([a, b]) => vivo && paint(a, b))
      .catch(() => vivo && paint(null, null));
  cargar();
  const reintentar = () => cargar();
  window.addEventListener('online', reintentar);
  const t = setInterval(cargar, 30 * 60 * 1000);
  onViewCleanup(() => {
    vivo = false;
    clearInterval(t);
    window.removeEventListener('online', reintentar);
  });
  return card;
}

// ---- Cuenta atrás compacta (antes del viaje)
function countdownCard({ tripStart, tripEnd, hoy }) {
  const days = daysBetween(tripStart, hoy);
  const frac = Math.max(0.04, 1 - Math.min(days, 120) / 120);
  const R = 40;
  const C = 2 * Math.PI * R;
  const ring = `<svg width="76" height="76" viewBox="0 0 92 92" aria-hidden="true"><circle cx="46" cy="46" r="${R}" fill="none" stroke="currentColor" stroke-opacity=".16" stroke-width="9"/><circle cx="46" cy="46" r="${R}" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(1)}" transform="rotate(-90 46 46)"/></svg>`;
  const ringBox = h('div', { class: 'hm-count__ring' });
  ringBox.innerHTML = ring;
  ringBox.append(h('b', {}, String(days)));
  return h(
    'button',
    { class: 'hm-count', type: 'button', onClick: () => (location.hash = '#/itinerario') },
    ringBox,
    h('div', { class: 'hm-count__txt' }, h('b', {}, days === 1 ? 'día para el viaje' : 'días para el viaje'), tripEnd ? h('small', {}, icon('calendario', { size: 15, strokeWidth: 2 }), fmtDate(tripStart) + ' → ' + fmtDate(tripEnd)) : null),
    icon('chevron', { size: 20, strokeWidth: 2.4 })
  );
}

// ---- Lo que necesito ahora (billete, cartera, check-in / seguro)
function proximoBillete() {
  const hoy = todayISO();
  const yo = getSetting('currentPerson');
  const docs = storeList('documentos').filter((d) => d.tipo === 'Vuelo' || d.tipo === 'Tren' || d.tipo === 'Bus');
  // Solo mis billetes; los de otros no cuentan.
  return docs.filter((d) => (!yo || esDe(d, yo)) && d.fecha && d.fecha >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')))[0] || null;
}
function abrirBillete(d) {
  if (!d) return void (location.hash = '#/cartera');
  return d.archivo ? openArchivo(d) : detalleBillete(d);
}
function billeteCard(d) {
  return h(
    'button',
    { class: 'hm-bill', type: 'button', onClick: () => abrirBillete(d) },
    h('span', { class: 'hm-bill__ic' }, icon(d.tipo === 'Vuelo' ? 'avion' : 'documentos', { size: 22, strokeWidth: 1.9 })),
    h('span', { class: 'hm-bill__txt' }, h('small', {}, 'TU PRÓXIMO BILLETE'), h('b', {}, d.titulo || d.tipo), h('span', {}, [diaLabel(d.fecha), d.hora, d.aerolinea].filter(Boolean).join(' · '))),
    icon('chevron', { size: 20, strokeWidth: 2.4 })
  );
}
function hmTile(ic, color, titulo, sub, fn) {
  return h('button', { class: 'hm-tile', type: 'button', onClick: fn }, h('span', { class: 'hm-tile__ic qa__ic--' + color }, icon(ic, { size: 20, strokeWidth: 2 })), h('span', { class: 'hm-tile__txt' }, h('b', {}, titulo), h('small', {}, sub)));
}
function nowSection(phase) {
  const hoy = todayISO();
  const prox = proximoBillete();
  // Antes del viaje el billete va siempre; durante el viaje, solo si es hoy o mañana.
  const verBillete = prox && (phase !== 'during' || daysBetween(prox.fecha, hoy) <= 1);
  const s = seguroActual();
  const pend = checkinsPendientes().length;
  const tiles =
    phase === 'during'
      ? [hmTile('museo', 'olive', 'Cartera', carteraMod.resumen(), carteraMod.abrir), hmTile('candado', 'coral', 'Seguro', s && s.telefono ? 'Llamar 24 h' : s ? 'Ficha' : 'Rellénalo', () => (s && s.telefono ? openExternal(telUrl(s.telefono)) : (location.hash = '#/seguro')))]
      : [hmTile('museo', 'olive', 'Cartera', carteraMod.resumen(), carteraMod.abrir), hmTile('check', 'sea', 'Check-in', pend ? pend + (pend === 1 ? ' pendiente' : ' pendientes') : 'Vuelos', abrirCheckins)];
  return section(phase === 'during' ? 'Por si lo necesitas' : 'Lo que necesito ahora', h('div', { class: 'hm-now' }, verBillete ? billeteCard(prox) : null, h('div', { class: 'hm-tiles' }, ...tiles)));
}

// ---- Después: las dos siguientes actividades de hoy
function despuesCard(deHoy, siguiente, nowMin) {
  const idx = deHoy.findIndex((i) => siguiente && i.id === siguiente.id);
  const resto = (idx >= 0 ? deHoy.slice(idx + 1) : deHoy.filter((i) => timeToMinutes(i.hora) >= nowMin)).filter((i) => !i.hecho).slice(0, 2);
  if (!resto.length) return null;
  return section('Después', h('div', { class: 'hm-after' }, ...resto.map((it) => h('button', { class: 'hm-after__row', type: 'button', onClick: () => openDay(it.fecha) }, h('span', { class: 'hm-after__h' }, it.hora || '—'), h('span', { class: 'hm-after__t' }, it.titulo), icon('chevron', { size: 16, strokeWidth: 2.4 })))));
}

// ---- Botón pequeño hacia la configuración básica del viaje (parpadea hasta que está configurado)
function configButton() {
  if (myBudget()) return null;
  return h(
    'button',
    { class: 'cfg-btn cfg-btn--blink', type: 'button', onClick: openBudgetForm },
    icon('euro', { size: 18, strokeWidth: 2 }),
    h('span', {}, 'Configura tu presupuesto'),
    icon('chevron', { size: 16, strokeWidth: 2.4 })
  );
}

export function title() {
  return tituloSaludo();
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
  const yo = getSetting('currentPerson');
  // Las entradas son personales: cada persona ve en Inicio solo las que tiene asignadas.
  const entradasHoy = storeList('documentos').filter((d) => d.fecha === hoy && d.tipo === 'Entrada' && yo && (d.asignado === yo || d.asignado === 'Todos'));

  const ciudad = phase === 'during' ? cityForMoment(hoy, nowMin) : getSetting('homeCity') || 'Lima';

  const fragment = h('div', {});
  // Orden: lo más importante primero, según la fase del viaje.
  if (phase === 'before') fragment.append(countdownCard({ tripStart, tripEnd, hoy }));
  else if (siguiente && phase === 'during') fragment.append(nextCard({ act: siguiente, hoy, nowMin, phase, tripStart, tripEnd }));
  else if (phase !== 'empty') fragment.append(heroCard({ phase, tripStart, tripEnd, hoy }));
  if (phase === 'during' && deHoy.length) {
    const d = despuesCard(deHoy, siguiente, nowMin);
    if (d) fragment.append(d);
  }
  fragment.append(nowSection(phase));
  if (entradasHoy.length) fragment.append(entradasSection(entradasHoy));
  fragment.append(weatherCard(ciudad, hoy));
  const cfg = configButton();
  if (cfg) fragment.append(cfg);

  const prox = allReminders().filter((r) => r.alert.getTime() - Date.now() < 48 * 3600000).slice(0, 3);
  if (prox.length) fragment.append(section('Próximos avisos', list(...prox.map((r) => reminderRow(r, { compact: true }))), null, { label: 'Ver todos', onClick: () => (location.hash = '#/recordatorios') }));
  const bc = myBudget() ? budgetCard({ compact: true }) : null;
  if (bc) fragment.append(h('section', { class: 'section' }, bc));
  return fragment;
}
