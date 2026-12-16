import { h, fmtMoney, fmtDateLong, fmtDate, todayISO, icon, avatarColor, avatar } from '../ui.js';
import { openExternal, directionsUrl } from '../platform.js';
import { list as storeList, allLocal } from '../store.js';
import { all as settingsAll, get as getSetting } from '../settings.js';
import { section, row, list, barChart, statTile, progressRing } from './common.js';
import { penNote } from '../fx.js';
import { budgetCard } from './presupuesto.js';
import { openCalc } from './calculadora.js';
import { allReminders, reminderRow, create as addRecordatorio } from './recordatorios.js';
import { create as addActividad, openDay } from './itinerario.js';
import { create as addGasto, baseOf, paidByPerson, groupTotal } from './gastos.js';
import { create as addLugar } from './lugares.js';
import { openArchivo, archivoLabel, openEntradas } from './documentos.js';
import { forecast, resolveCoords, cityForMoment } from '../weather.js';
import { CITY_COUNTRY } from '../geo.js';

export const meta = { key: 'hoy', label: 'Hoy', icon: 'sol' };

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

function weatherChip(ciudad, fecha) {
  const iconBox = h('span', { class: 'wxchip__ic' }, icon('parcial', { size: 22, strokeWidth: 1.8 }));
  const temp = h('span', { class: 'wxchip__temp' }, '—');
  const desc = h('span', { class: 'wxchip__desc' }, ciudad || 'Clima');
  const chip = h('div', { class: 'wxchip' }, iconBox, h('span', { class: 'wxchip__info' }, temp, desc));
  resolveCoords(ciudad).then((c) => {
    if (!c) {
      temp.textContent = ciudad || '—';
      desc.textContent = 'Clima';
      return;
    }
    forecast(c.lat, c.lng, fecha)
      .then((w) => {
        if (!w) {
          temp.textContent = ciudad || '—';
          desc.textContent = 'Sin pronóstico aún';
          return;
        }
        iconBox.replaceChildren(icon(w.ico, { size: 22, strokeWidth: 1.8 }));
        temp.textContent = Math.round(w.tmax) + '° / ' + Math.round(w.tmin) + '°';
        desc.textContent = (ciudad ? ciudad + ' · ' : '') + w.desc;
      })
      .catch(() => {});
  });
  return chip;
}

function quickActions() {
  const items = [
    { ic: 'euro', lb: 'Gasto', color: 'olive', fn: () => addGasto() },
    { ic: 'calculadora', lb: 'Calculadora', color: 'sea', fn: openCalc },
    { ic: 'mapa', lb: 'Mapa', color: 'teal', fn: () => (location.hash = '#/mapa') },
    { ic: 'documentos', lb: 'Entradas', color: 'plum', fn: openEntradas },
    { ic: 'calendario', lb: 'Actividad', color: 'sea', fn: () => addActividad() },
    { ic: 'lugares', lb: 'Lugar', color: 'coral', fn: () => addLugar() },
    { ic: 'reloj', lb: 'Recordatorio', color: 'rose', fn: () => addRecordatorio() },
    { ic: 'maleta', lb: 'Equipaje', color: 'sun', fn: () => (location.hash = '#/checklist') },
  ];
  return h(
    'div',
    { class: 'qa' },
    ...items.map((it) =>
      h(
        'button',
        { class: 'qa__item', type: 'button', onClick: it.fn },
        h('span', { class: 'qa__ic qa__ic--' + it.color }, icon(it.ic, { size: 22, strokeWidth: 2 })),
        h('span', { class: 'qa__lb' }, it.lb)
      )
    )
  );
}

function heroCard({ phase, tripStart, tripEnd, ciudad, hoy, firstCity }) {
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
    big = 'Día ' + n;
    label = 'de ' + total + ' · ¡a disfrutar!';
    pct = Math.min(100, Math.round((n / total) * 100));
  } else if (phase === 'after') {
    big = '¡Listo!';
    label = 'Viaje completado';
    pct = 100;
  } else {
    big = '✈︎';
    label = 'Añade actividades para empezar la cuenta atrás';
  }
  const route = (getSetting('countryOrder') || []).filter(Boolean);
  return h(
    'div',
    { class: 'hero-card hero-card--' + phase },
    h('div', { class: 'hero-card__deco', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'hero-card__top' },
      h('span', { class: 'hero-card__eyebrow' }, name),
      weatherChip(ciudad, hoy)
    ),
    h('div', { class: 'hero-card__big' }, big),
    h('div', { class: 'hero-card__label' }, label),
    tripStart && tripEnd
      ? h(
          'div',
          { class: 'hero-card__dates' },
          icon('calendario', { size: 15, strokeWidth: 2 }),
          h('span', {}, fmtDate(tripStart) + ' → ' + fmtDate(tripEnd)),
          firstCity && phase === 'before' ? h('span', { class: 'hero-card__dot' }, '· Empieza en ' + firstCity) : null
        )
      : null,
    phase === 'during' || phase === 'after'
      ? h('div', { class: 'hero-card__bar' }, h('span', { style: { width: pct + '%' } }))
      : null,
    route.length > 1 ? h('div', { class: 'route' }, ...route.flatMap((p, i) => [i ? h('span', { class: 'route__sep' }) : null, h('span', { class: 'route__stop' }, p)])) : null
  );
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

function nextCard(it, hoy, nowMin) {
  const place = { nombre: it.lugar, direccion: it.direccion, lat: it.lat, lng: it.lng };
  return section(
    'Lo próximo',
    h(
      'div',
      { class: 'next', role: 'button', tabindex: '0', onClick: (e) => { if (!e.target.closest('button')) openDay(it.fecha); } },
      h(
        'div',
        { class: 'next__time' },
        h('span', { class: 'next__rel' }, relTime(it, hoy, nowMin)),
        h('span', { class: 'next__date' }, [fmtDate(it.fecha), it.hora].filter(Boolean).join(' · '))
      ),
      h('div', { class: 'next__title' }, it.titulo),
      it.lugar ? h('div', { class: 'next__place' }, icon('lugares', { size: 15, strokeWidth: 2 }), h('span', {}, it.lugar)) : null,
      h(
        'div',
        { class: 'next__actions' },
        it.lugar || it.direccion || it.lat
          ? h('button', { class: 'btn btn--small btn--primary', type: 'button', onClick: () => openExternal(directionsUrl(place)) }, icon('navegar', { size: 15, strokeWidth: 2 }), 'Cómo llegar')
          : null,
        h('button', { class: 'btn btn--small', type: 'button', onClick: () => openDay(it.fecha) }, 'Ver el día')
      )
    )
  );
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

function statsGrid(gastos, itinerario, checklist) {
  const cur = settingsAll().currency;
  const totalViaje = groupTotal(gastos);
  const totalHoy = groupTotal(gastos.filter((g) => g.fecha === todayISO()));
  const listos = checklist.filter((c) => c.hecho).length;
  const hechas = itinerario.filter((i) => i.hecho).length;
  return section(
    'Resumen',
    h(
      'div',
      { class: 'stats' },
      statTile({ iconName: 'euro', color: 'olive', label: 'Gastado hoy', value: fmtMoney(totalHoy, cur), onClick: () => (location.hash = '#/gastos') }),
      statTile({ iconName: 'grafica', color: 'sea', label: 'Total del viaje', value: fmtMoney(totalViaje, cur), sub: gastos.filter((g) => g.tipo !== 'reembolso').length + ' gastos', onClick: () => (location.hash = '#/gastos') }),
      statTile({ iconName: 'calendario', color: 'coral', label: 'Actividades', value: hechas + '/' + itinerario.length, sub: 'completadas', onClick: () => (location.hash = '#/itinerario') }),
      statTile({ iconName: 'maleta', color: 'sun', label: 'Equipaje', value: listos + '/' + checklist.length, sub: 'listos', onClick: () => (location.hash = '#/checklist') })
    ),
    penNote(totalViaje)
  );
}

function equipajeSection(checklist) {
  const done = checklist.filter((c) => c.hecho).length;
  const pct = checklist.length ? Math.round((done / checklist.length) * 100) : 0;
  return section(
    'Equipaje',
    h(
      'div',
      { class: 'card card--link pack', role: 'button', tabindex: '0', onClick: () => (location.hash = '#/checklist') },
      progressRing(pct, 52),
      h('div', { class: 'pack__info' }, h('strong', {}, done + ' de ' + checklist.length + ' cosas listas'), h('span', { class: 'muted small' }, pct === 100 ? '¡Maletas cerradas!' : 'Toca para revisar la lista')),
      h('span', { class: 'card__chev' }, icon('chevron', { size: 18, strokeWidth: 2.4 }))
    )
  );
}

function gastosChart(gastos) {
  if (!gastos.length) {
    return section('Gastos por persona', list(row({ iconName: 'euro', iconColor: 'gray', title: 'Sin gastos aún', sub: 'Registra el primero con el botón «Gasto»', chevron: true, onClick: () => (location.hash = '#/gastos') })));
  }
  const byPerson = paidByPerson(gastos).filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  return section(
    'Gastos por persona',
    h(
      'div',
      { class: 'card chart-wrap' },
      barChart(byPerson.map((p) => ({ label: p.label, value: p.value, colorClass: avatarColor(p.label) })), { currency: settingsAll().currency }),
      h('button', { class: 'btn btn--small btn--block', type: 'button', style: { marginTop: '14px' }, onClick: () => (location.hash = '#/gastos') }, 'Ver quién debe a quién')
    ),
    null,
    null
  );
}

const COL_LABEL = {
  itinerario: ['la actividad', 'titulo'],
  lugares: ['el lugar', 'nombre'],
  gastos: ['el gasto', 'descripcion'],
  hospedajes: ['el hospedaje', 'nombre'],
  documentos: ['la reserva', 'titulo'],
  checklist: ['en el equipaje', 'titulo'],
  notas: ['la nota', 'titulo'],
  enlaces: ['el recurso', 'titulo'],
};

function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'ahora';
  if (m < 60) return 'hace ' + m + ' min';
  const hh = Math.round(m / 60);
  if (hh < 24) return 'hace ' + hh + ' h';
  const d = Math.round(hh / 24);
  return d === 1 ? 'ayer' : 'hace ' + d + ' días';
}

function feedSection() {
  const items = allLocal()
    .filter((x) => x.updated_by && x.updated_at && COL_LABEL[x.collection])
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
    .slice(0, 5);
  if (!items.length) return null;
  return section(
    'Actividad de la familia',
    h(
      'div',
      { class: 'list feed' },
      ...items.map((x) => {
        const [lbl, field] = COL_LABEL[x.collection];
        const verbo = x.deleted ? 'eliminó' : x.created_at === x.updated_at || !x.created_at ? 'añadió' : 'actualizó';
        return h(
          'div',
          { class: 'feed__item' },
          avatar(x.updated_by, 'sm'),
          h('div', { class: 'feed__txt' }, h('b', {}, x.updated_by), h('span', {}, ' ' + verbo + ' ' + lbl + ' '), h('b', {}, '«' + (x[field] || '—') + '»')),
          h('span', { class: 'feed__when' }, ago(x.updated_at))
        );
      })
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
  const tripEnd = fechas.length ? fechas[fechas.length - 1] : tripStart;
  const phase = !tripStart ? 'empty' : hoy < tripStart ? 'before' : tripEnd && hoy > tripEnd ? 'after' : 'during';

  const deHoy = itinerario.filter((i) => i.fecha === hoy).sort((a, b) => timeToMinutes(a.hora) - timeToMinutes(b.hora));
  const proximas = itinerario.filter((i) => i.fecha && i.fecha > hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  const siguiente = deHoy.find((i) => !i.hecho && timeToMinutes(i.hora) >= nowMin) || proximas[0] || null;

  const gastos = storeList('gastos');
  const checklist = storeList('checklist');
  const entradasHoy = storeList('documentos').filter((d) => d.fecha === hoy && d.tipo === 'Entrada');

  const firstCity = cityForMoment(tripStart || hoy, 0) || cityFromText((itinerario.find((i) => i.fecha === tripStart && i.lugar) || {}).lugar);
  const ciudad = phase === 'during' ? cityForMoment(hoy, nowMin) : getSetting('homeCity') || 'Lima';

  const fragment = h('div', {});
  fragment.append(heroCard({ phase, tripStart, tripEnd, ciudad, hoy, firstCity }));
  fragment.append(quickActions());

  if (phase === 'during') {
    if (siguiente) fragment.append(nextCard(siguiente, hoy, nowMin));
    fragment.append(agendaSection(deHoy, siguiente, nowMin));
    if (entradasHoy.length) fragment.append(entradasSection(entradasHoy));
  } else {
    if (siguiente) fragment.append(nextCard(siguiente, hoy, nowMin));
    if (entradasHoy.length) fragment.append(entradasSection(entradasHoy));
    if (phase !== 'after' && checklist.length) fragment.append(equipajeSection(checklist));
  }

  const prox = allReminders().filter((r) => r.alert.getTime() - Date.now() < 48 * 3600000).slice(0, 3);
  if (prox.length) {
    fragment.append(section('Próximos avisos', list(...prox.map((r) => reminderRow(r, { compact: true }))), null, { label: 'Ver todos', onClick: () => (location.hash = '#/recordatorios') }));
  }
  const bc = budgetCard({ compact: true });
  if (bc) fragment.append(h('section', { class: 'section' }, bc));
  fragment.append(statsGrid(gastos, itinerario, checklist));
  const feed = feedSection();
  if (feed) fragment.append(feed);
  fragment.append(gastosChart(gastos));

  return fragment;
}

export function primaryAction() {
  return { icon: 'plus', label: 'Nuevo gasto', onClick: addGasto };
}
