import { h, fmtDateLong, fmtDate, todayISO, icon, onViewCleanup } from '../ui.js';
import { openExternal, telUrl, directionsUrl } from '../platform.js';
import { list as storeList } from '../store.js';
import { get as getSetting } from '../settings.js';
import { section, row, list } from './common.js';
import { myBudget } from './presupuesto.js';
import { allReminders, reminderRow } from './recordatorios.js';
import { openDay } from './itinerario.js';
import { openArchivo, archivoLabel } from './documentos.js';
import { current as seguroActual } from './seguro.js';
import { abrirCheckins, checkinsPendientes } from '../checkin.js';
import { forecast, resolveCoords, cityForMoment, tempAdvice, cityForDay } from '../weather.js';
import { wxIcon } from '../wxicons.js';
import { CITY_COUNTRY } from '../geo.js';
import { openWallet, nombreEntrada, diaLabel } from '../cartera.js';
import { titulo as tituloSaludo, subtitulo as subtituloSaludo } from '../saludo.js';
import * as carteraMod from './cartera.js';
import { esDe } from '../aerolineas.js';
import { bannerDeHoy, mostrarBienvenida } from '../bienvenida.js';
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
    h('div', { class: 'next-card__meta' }, [act.hora, lugar, act.duracion ? 'Visita: ' + act.duracion : ''].filter(Boolean).join(' · ')),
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
  // Al tocarlo: previsión completa de esa ciudad (con su país, para no confundir ciudades con el mismo nombre).
  const abrirTiempo = () => {
    const nombre = ciudad || 'Lima';
    const pais = CITY_COUNTRY[nombre] || '';
    openExternal('https://www.google.com/search?q=' + encodeURIComponent('tiempo en ' + nombre + (pais ? ' ' + pais : '')));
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
      tEl.textContent = Math.round(a.temp != null ? a.temp : a.tmax) + '°';
      mmEl.textContent = 'Máx ' + Math.round(a.tmax) + '° · Mín ' + Math.round(a.tmin) + '°';
      icoEl.replaceChildren(wxIcon(a.kind, 72));
      icoEl.setAttribute('title', a.desc);
      msgEl.textContent = a.desc + ' · ' + tempAdvice(a.tmin).text;
      const t0 = a.temp != null ? a.temp : a.tmax;
      card.classList.toggle('wx2--cool', t0 < 18 || /lluvia|llovizna|nublado|niebla|nieve|aguanieve|tormenta/.test(a.kind));
      card.classList.toggle('wx2--night', /^noche/.test(a.kind));
      card.classList.toggle('wx2--warm', !card.classList.contains('wx2--cool') && !/^noche/.test(a.kind));
    }
    manEl.replaceChildren(...(b ? [wxIcon(b.kind, 26), document.createTextNode(Math.round(b.tmax) + '°')] : [document.createTextNode('—')]));
  };
  // Se actualiza sola: al abrir, al recuperar wifi o datos, y cada media hora mientras está a la vista.
  let vivo = true;
  const cargar = () =>
    resolveCoords(ciudad)
      .then((c) => {
        if (!c) return [null, null];
        return Promise.all([forecast(c.lat, c.lng, hoy, { ahora: true }), forecast(c.lat, c.lng, addDays(hoy, 1))]);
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

// ---- Recordatorio de check-in (durante el viaje): vuelo mío sin check-in que sale en las próximas 48 h
function checkinCard(now) {
  const pend = checkinsPendientes().filter((d) => {
    if (!d.fecha) return false;
    const sale = new Date(d.fecha + 'T' + (d.hora || '12:00') + ':00');
    const falta = sale.getTime() - now.getTime();
    return falta > 0 && falta <= 48 * 3600000;
  });
  if (!pend.length) return null;
  const d = pend[0];
  const sale = new Date(d.fecha + 'T' + (d.hora || '12:00') + ':00');
  const cuando = diaLabel(d.fecha) + (d.hora ? ' · ' + d.hora : '');
  return h(
    'button',
    { class: 'hm-bill hm-chk', type: 'button', onClick: abrirCheckins },
    h('span', { class: 'hm-bill__ic' }, icon('avion', { size: 22, strokeWidth: 1.9 })),
    h('span', { class: 'hm-bill__txt' }, h('small', {}, 'HAZ EL CHECK-IN'), h('b', {}, d.titulo || 'Vuelo'), h('span', {}, 'Ya está abierto · sale ' + cuando + (pend.length > 1 ? ' · +' + (pend.length - 1) + ' más' : ''))),
    icon('chevron', { size: 20, strokeWidth: 2.4 })
  );
}

// ---- Cuenta atrás compacta (antes del viaje)
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const isoDe = (y, m, d) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');

// Días en que se cambia de ciudad: vuelos, trenes y buses guardados (sin contar la salida y el regreso).
function diasDeTraslado(tripStart, tripEnd) {
  const f = new Set();
  for (const d of storeList('documentos')) if (['Vuelo', 'Tren', 'Bus'].includes(d.tipo) && d.fecha) f.add(d.fecha);
  for (const i of storeList('itinerario')) if (i.fecha && /^(Vuelo|Tren|Bus)\b/.test(i.titulo || '')) f.add(i.fecha);
  return new Set([...f].filter((x) => x > tripStart && x < tripEnd));
}

// Calendario de la cuenta atrás: los días pasados se apagan, hoy en azul, la salida en rojo, el regreso en rojo claro y los cambios de ciudad en amarillo.
function calendarioCuentaAtras({ tripStart, tripEnd, hoy }) {
  const fin = tripEnd || tripStart;
  const tras = diasDeTraslado(tripStart, fin);
  const [hy, hm] = hoy.split('-').map(Number);
  const [fy, fm] = fin.split('-').map(Number);
  const meses = [];
  for (let y = hy, m = hm - 1; y < fy || (y === fy && m <= fm - 1); m++) {
    if (m > 11) {
      m = 0;
      y++;
    }
    meses.push([y, m]);
    if (y === fy && m === fm - 1) break;
  }
  let cur = 0;
  let elegido = null;
  const panel = h('div', { class: 'cal2__pop', hidden: true });
  // Días con algo apuntado (actividades, reservas, alojamientos): se pueden tocar para ver el resumen.
  const conCosas = () => {
    const set = new Set();
    for (const i of storeList('itinerario')) if (i.fecha) set.add(i.fecha);
    for (const d of storeList('documentos')) if (d.fecha) set.add(d.fecha);
    for (const a of storeList('hospedajes')) { if (a.fecha_in) set.add(a.fecha_in); if (a.fecha_out) set.add(a.fecha_out); }
    return set;
  };
  const titulo = h('b', { class: 'cal2__mes' });
  const svgBox = h('div', { class: 'cal2__svg' });
  const prev = h('button', { class: 'cal2__nav', type: 'button', 'aria-label': 'Mes anterior', onClick: () => ir(cur - 1) }, icon('chevronL', { size: 18, strokeWidth: 2.4 }));
  const next = h('button', { class: 'cal2__nav', type: 'button', 'aria-label': 'Mes siguiente', onClick: () => ir(cur + 1) }, icon('chevron', { size: 18, strokeWidth: 2.4 }));
  function pintar() {
    const [y, m] = meses[cur];
    titulo.textContent = MESES[m] + ' ' + y;
    prev.disabled = cur === 0;
    next.disabled = cur === meses.length - 1;
    const primero = (new Date(y, m, 1).getDay() + 6) % 7;
    const nd = new Date(y, m + 1, 0).getDate();
    const marcados = conCosas();
    let g = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => `<text x="${22 + i * 44}" y="12" text-anchor="middle" font-size="11" fill="var(--ink-3)">${l}</text>`).join('');
    for (let d = 1; d <= nd; d++) {
      const k = primero + d - 1;
      const cx = 22 + (k % 7) * 44;
      const cy = 36 + Math.floor(k / 7) * 34;
      const iso = isoDe(y, m, d);
      if (iso < hoy) {
        g += `<circle cx="${cx}" cy="${cy}" r="2" fill="var(--ink-3)" fill-opacity=".45"/>`;
        continue;
      }
      let fill = '';
      let stroke = '';
      let col = 'var(--ink)';
      if (iso > tripStart && iso < fin) { fill = 'color-mix(in srgb, var(--accent) 24%, transparent)'; col = 'var(--accent)'; }
      if (tras.has(iso)) { fill = 'color-mix(in srgb, var(--c-sun) 55%, transparent)'; col = 'var(--ink)'; }
      if (iso === fin && fin !== tripStart) { fill = 'color-mix(in srgb, var(--c-red) 22%, transparent)'; stroke = ' stroke="var(--c-red)" stroke-width="2"'; col = 'var(--c-red)'; }
      if (iso === tripStart) { fill = 'var(--c-red)'; col = '#fff'; }
      if (iso === hoy) { fill = 'var(--accent)'; stroke = ''; col = '#fff'; }
      const tocable = marcados.has(iso) || (iso >= tripStart && iso <= fin);
      if (iso === elegido) g += `<circle cx="${cx}" cy="${cy}" r="17" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
      if (fill) g += `<circle cx="${cx}" cy="${cy}" r="14" fill="${fill}"${stroke}/>`;
      g += `<text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="14" font-weight="${fill ? 700 : 500}" fill="${col}">${d}</text>`;
      if (marcados.has(iso) && !fill) g += `<circle cx="${cx}" cy="${cy + 11}" r="2" fill="var(--accent)"/>`;
      if (tocable) g += `<rect class="cal2__hit" data-iso="${iso}" x="${cx - 20}" y="${cy - 16}" width="40" height="32" rx="10" fill="transparent"/>`;
    }
    svgBox.innerHTML = `<svg viewBox="0 0 308 ${36 + Math.ceil((primero + nd) / 7) * 34 - 12}" width="100%" role="img" aria-label="Calendario de ${MESES[m]}">${g}</svg>`;
  }
  function ir(i) {
    const nuevo = Math.max(0, Math.min(meses.length - 1, i));
    if (nuevo === cur) return;
    const dir = nuevo > cur ? 'sig' : 'ant';
    cur = nuevo;
    pintar();
    // El mes nuevo entra deslizándose desde el lado hacia el que se avanza.
    svgBox.classList.remove('cal2--sig', 'cal2--ant');
    void svgBox.offsetWidth;
    svgBox.classList.add('cal2--' + dir);
  }
  // Mensaje que se teclea solo en el día de salida y en el de regreso (siguen las fechas del viaje).
  let tecleo = null;
  function mensajeTecleado(iso) {
    const texto = iso === tripStart ? 'Nos vamos a España' : iso === fin ? 'Ha sido un viaje inolvidable' : null;
    if (!texto) return null;
    const vivo = h('span', { 'aria-hidden': 'true' });
    const el = h('p', { class: 'cal2__msg', role: 'img', 'aria-label': texto }, vivo, h('i', { 'aria-hidden': 'true' }));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      vivo.textContent = texto;
      return el;
    }
    let n = 0;
    tecleo = setInterval(() => {
      vivo.textContent = texto.slice(0, ++n);
      if (n >= texto.length || !panel.isConnected) {
        clearInterval(tecleo);
        el.classList.add('cal2__msg--fin');
      }
    }, 38);
    return el;
  }
  // Resumen del día dentro de la tarjeta: se puede seguir navegando por el calendario con él abierto.
  function resumen(iso) {
    if (elegido === iso) { cerrar(); return; }
    elegido = iso;
    clearInterval(tecleo);
    pintar();
    const acts = storeList('itinerario').filter((i) => i.fecha === iso).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
    const docs = storeList('documentos').filter((d) => d.fecha === iso && d.tipo !== 'Documento');
    const entra = storeList('hospedajes').filter((a) => a.fecha_in === iso);
    const sale = storeList('hospedajes').filter((a) => a.fecha_out === iso && a.fecha_in !== iso);
    const ciudad = iso === tripStart ? 'Lima → Madrid' : cityForDay(iso);
    const fila = (ic, txt, sub) => h('div', { class: 'cal2__fila' }, h('span', { class: 'cal2__fic' }, icon(ic, { size: 16, strokeWidth: 2 })), h('span', { class: 'cal2__ftx' }, h('b', {}, txt), sub ? h('small', {}, sub) : null));
    const filas = [];
    for (const a of entra) filas.push(fila('casa', 'Entrada: ' + (a.nombre || 'alojamiento'), a.ciudad || ''));
    for (const a of sale) filas.push(fila('casa', 'Salida: ' + (a.nombre || 'alojamiento'), a.ciudad || ''));
    for (const d of docs.filter((d) => d.tipo === 'Vuelo' || d.tipo === 'Tren' || d.tipo === 'Bus')) filas.push(fila('avion', d.titulo || d.tipo, d.hora || ''));
    const resto = acts.filter((a) => !docs.some((d) => d.titulo && a.titulo && d.titulo === a.titulo));
    for (const a of resto.slice(0, 5)) filas.push(fila(/^(Vuelo|Tren|Bus)\b/.test(a.titulo || '') ? 'avion' : 'lugares', a.titulo || 'Actividad', [a.hora, a.duracion ? 'Visita: ' + a.duracion : ''].filter(Boolean).join(' · ')));
    if (resto.length > 5) filas.push(h('small', { class: 'cal2__mas' }, '+ ' + (resto.length - 5) + ' más'));
    const entradas = docs.filter((d) => d.tipo === 'Entrada').length;
    const partes = [
      h('div', { class: 'cal2__pophead' }, h('div', {}, h('b', {}, fmtDateLong(iso)), ciudad ? h('small', {}, ciudad) : null), h('button', { class: 'cal2__x', type: 'button', 'aria-label': 'Cerrar resumen', onClick: cerrar }, icon('cerrar', { size: 16, strokeWidth: 2.6 }))),
      mensajeTecleado(iso),
      filas.length ? h('div', { class: 'cal2__filas' }, ...filas) : h('small', { class: 'cal2__vacio' }, 'Nada apuntado todavía para este día.'),
      entradas ? h('small', { class: 'cal2__mas' }, entradas + (entradas === 1 ? ' entrada guardada' : ' entradas guardadas') + ' para este día') : null,
      acts.length ? h('button', { class: 'cal2__ver', type: 'button', onClick: () => openDay(iso) }, 'Ver el día completo', icon('chevron', { size: 14, strokeWidth: 2.6 })) : null
    ];
    panel.replaceChildren(...partes.filter(Boolean));
    panel.hidden = false;
    panel.classList.remove('cal2__pop--on');
    void panel.offsetWidth;
    panel.classList.add('cal2__pop--on');
  }
  function cerrar() {
    elegido = null;
    clearInterval(tecleo);
    panel.hidden = true;
    pintar();
  }
  svgBox.addEventListener('click', (e) => {
    const hit = e.target.closest && e.target.closest('[data-iso]');
    if (hit) resumen(hit.getAttribute('data-iso'));
  });
  let x0 = null;
  svgBox.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  svgBox.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (dx < -40) ir(cur + 1);
    else if (dx > 40) ir(cur - 1);
  });
  pintar();
  const dot = (c, t, anillo) => h('span', { class: 'cal2__leg' }, h('i', { style: 'background:' + c + (anillo ? ';box-shadow:inset 0 0 0 1.5px var(--c-red)' : '') }), t);
  return h(
    'div',
    { class: 'cal2' },
    h('div', { class: 'cal2__head' }, prev, titulo, next),
    svgBox,
    panel,
    h(
      'div',
      { class: 'cal2__legend' },
      dot('var(--accent)', 'Hoy'),
      dot('var(--c-red)', 'Salida'),
      dot('color-mix(in srgb, var(--c-red) 22%, transparent)', 'Regreso', true),
      dot('color-mix(in srgb, var(--c-sun) 55%, transparent)', 'Cambio de ciudad')
    )
  );
}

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
    'div',
    { class: 'hm-count hm-count--cal' },
    h(
      'div',
      { class: 'hm-count__top' },
      ringBox,
      h('div', { class: 'hm-count__txt' }, h('b', {}, days === 1 ? 'día para el viaje' : 'días para el viaje'), tripEnd ? h('small', {}, icon('calendario', { size: 15, strokeWidth: 2 }), fmtDate(tripStart) + ' → ' + fmtDate(tripEnd)) : null)
    ),
    calendarioCuentaAtras({ tripStart, tripEnd, hoy })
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
  const b = myBudget();
  if (b && (Number(b.total) > 0 || Number(b.diario) > 0)) return null; // con presupuesto puesto, el aviso desaparece
  return h(
    'button',
    {
      class: 'cfg-btn cfg-btn--blink',
      type: 'button',
      // Enlace: lleva a Gastos y abre allí el formulario del presupuesto.
      onClick: () => {
        try { sessionStorage.setItem('viaje.irPresupuesto', '1'); } catch (_) {}
        location.hash = '#/gastos';
      },
    },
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
  if (phase === 'during') {
    const ci = checkinCard(now);
    if (ci) fragment.append(ci);
  }
  if (phase === 'during') mostrarBienvenida(bannerDeHoy(hoy, tripStart, tripEnd));
  const cfg = configButton();
  if (cfg) fragment.append(cfg);

  const prox = allReminders().filter((r) => r.alert.getTime() - Date.now() < 48 * 3600000).slice(0, 3);
  if (prox.length) fragment.append(section('Próximos avisos', list(...prox.map((r) => reminderRow(r, { compact: true }))), null, { label: 'Ver todos', onClick: () => (location.hash = '#/recordatorios') }));
  return fragment;
}
