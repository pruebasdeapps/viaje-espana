import { h, fmtDateLong, fmtDate, todayISO, addDaysISO, icon } from '../ui.js';
import { openExternal, telUrl, directionsUrl } from '../platform.js';
import { list as storeList } from '../store.js';
import { get as getSetting } from '../settings.js';
import { section, list } from './common.js';
import { myBudget } from './presupuesto.js';
import { allReminders, reminderRow } from './recordatorios.js';
import { openDay, verPlan } from './itinerario.js';
import { estallarConfeti, escena, prepararEscena } from '../celebra.js';
import { openArchivo } from './documentos.js';
import { current as seguroActual } from './seguro.js';
import { abrirCheckins, checkinsPendientes } from '../checkin.js';
import { cityForDay } from '../weather.js';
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

// Resumen abierto del calendario: se recuerda aquí porque Inicio se vuelve a dibujar al sincronizar
// y solo debe cerrarse con la ✕. `letras` es por dónde va el mensaje tecleado.
// `mes` es el mes que se está mirando y `escena`, la animación en 3D del día abierto.
const abierto = { iso: null, mes: '', letras: 0, escena: null };
const ANIO_BODA = 2022;
const MS_LETRA = 135;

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
  let cur = Math.max(0, meses.findIndex((x) => x.join('-') === abierto.mes));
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
  // Un mes dibujado. `alto` es la altura de su viewBox (5 o 6 semanas).
  const altoDe = ([y, m]) => 36 + Math.ceil(((new Date(y, m, 1).getDay() + 6) % 7 + new Date(y, m + 1, 0).getDate()) / 7) * 34 - 12;
  function mesSvg([y, m], marcados) {
    const primero = (new Date(y, m, 1).getDay() + 6) % 7;
    const nd = new Date(y, m + 1, 0).getDate();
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
      if (iso === abierto.iso) g += `<circle cx="${cx}" cy="${cy}" r="17" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
      if (fill) g += `<circle cx="${cx}" cy="${cy}" r="14" fill="${fill}"${stroke}/>`;
      g += `<text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="14" font-weight="${fill ? 700 : 500}" fill="${col}">${d}</text>`;
      if (marcados.has(iso) && !fill) g += `<circle cx="${cx}" cy="${cy + 11}" r="2" fill="var(--accent)"/>`;
      if (tocable) g += `<rect class="cal2__hit" data-iso="${iso}" x="${cx - 20}" y="${cy - 16}" width="40" height="32" rx="10" fill="transparent"/>`;
    }
    return `<svg viewBox="0 0 308 ${altoDe([y, m])}" width="100%" role="img" aria-label="Calendario de ${MESES[m]}">${g}</svg>`;
  }
  const pista = h('div', { class: 'cal2__pista' });
  svgBox.append(pista);
  // Coloca la pista: `p` va de -1 (mes anterior) a 1 (mes siguiente); la altura acompaña al dedo.
  function colocar(p, animar) {
    pista.style.transition = svgBox.style.transition = animar ? '' : 'none';
    pista.style.transform = `translate3d(${(-(cur + p) * 100).toFixed(3)}%, 0, 0)`;
    const a = altoDe(meses[cur]);
    const v = meses[cur + Math.sign(p)];
    svgBox.style.aspectRatio = '308 / ' + (v ? a + (altoDe(v) - a) * Math.min(1, Math.abs(p)) : a).toFixed(2);
  }
  // Todos los meses están dibujados, uno al lado del otro.
  function pintar() {
    const marcados = conCosas();
    pista.innerHTML = meses.map((x) => `<div class="cal2__pag">${mesSvg(x, marcados)}</div>`).join('');
    cabecera();
    colocar(0, false);
  }
  function cabecera() {
    const [y, m] = meses[cur];
    titulo.textContent = MESES[m] + ' ' + y;
    prev.disabled = cur === 0;
    next.disabled = cur === meses.length - 1;
    [...pista.children].forEach((x, i) => (i === cur ? x.removeAttribute('aria-hidden') : x.setAttribute('aria-hidden', 'true')));
  }
  function ir(i) {
    cur = Math.max(0, Math.min(meses.length - 1, i));
    abierto.mes = meses[cur].join('-'); // se recuerda aunque Inicio se redibuje o se cambie de sección
    void pista.offsetWidth;
    cabecera();
    colocar(0, true);
  }
  // Mensaje que se teclea solo en el día de salida y en el de regreso (siguen las fechas del viaje).
  let tecleo = null;
  const esAniversario = (iso) => storeList('itinerario').some((i) => i.fecha === iso && /aniversario/i.test(i.titulo || ''));
  const escenaDe = (iso) => {
    if (iso === tripStart) return 'despegue';
    if (iso === fin) return 'abrazo';
    if (esAniversario(iso)) return 'beso';
    return iso === addDaysISO(tripStart, 1) ? 'aterrizaje' : null;
  };
  function mensajeTecleado(iso) {
    const texto = iso === tripStart ? 'Nos vamos a España' : iso === fin ? 'Ha sido un viaje inolvidable' : esAniversario(iso) ? 'Feliz aniversario' : null;
    if (!texto) return null;
    const vivo = h('span', { 'aria-hidden': 'true' });
    const el = h('p', { class: 'cal2__msg', role: 'img', 'aria-label': texto }, vivo, h('i', { 'aria-hidden': 'true' }));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      vivo.textContent = texto;
      return el;
    }
    vivo.textContent = texto.slice(0, abierto.letras);
    if (abierto.letras >= texto.length) {
      el.classList.add('cal2__msg--fin');
      return el;
    }
    let visto = false;
    const este = setInterval(() => {
      if (!panel.isConnected) {
        if (visto) clearInterval(este); // Inicio se redibujó: sigue el calendario nuevo
        return;
      }
      visto = true;
      vivo.textContent = texto.slice(0, ++abierto.letras);
      if (abierto.letras >= texto.length) {
        if (iso === tripStart) estallarConfeti(el);
        clearInterval(este);
        el.classList.add('cal2__msg--fin');
      }
    }, MS_LETRA);
    tecleo = este;
    return el;
  }
  // Resumen del día dentro de la tarjeta: se puede seguir navegando por el calendario con él abierto.
  function resumen(iso) {
    if (abierto.iso === iso) return; // ya está abierto: solo se cierra con la ✕
    Object.assign(abierto, { iso, mes: meses[cur].join('-'), letras: 0, escena: escenaDe(iso) && escena(escenaDe(iso)) });
    pintar();
    llenar(iso);
    panel.classList.remove('cal2__pop--on');
    void panel.offsetWidth;
    panel.classList.add('cal2__pop--on');
    // Baja lo justo para que el resumen no quede tapado por la barra inferior.
    const r = panel.getBoundingClientRect();
    const falta = Math.min(r.bottom - (innerHeight - 110), r.top - 90);
    if (falta > 0) scrollBy({ top: falta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function llenar(iso) {
    clearInterval(tecleo);
    const acts = storeList('itinerario').filter((i) => i.fecha === iso).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
    const docs = storeList('documentos').filter((d) => d.fecha === iso && d.tipo !== 'Documento');
    const entra = storeList('hospedajes').filter((a) => a.fecha_in === iso);
    const sale = storeList('hospedajes').filter((a) => a.fecha_out === iso && a.fecha_in !== iso);
    const ciudad = iso === tripStart ? 'Lima → Madrid' : cityForDay(iso);
    // Cada línea se puede tocar: abre la ficha del plan o el billete.
    const fila = (ic, txt, sub, abrir) => h(abrir ? 'button' : 'div', { class: 'cal2__fila' + (abrir ? ' cal2__fila--ir' : ''), ...(abrir ? { type: 'button', onClick: abrir } : {}) }, h('span', { class: 'cal2__fic' }, icon(ic, { size: 16, strokeWidth: 2 })), h('span', { class: 'cal2__ftx' }, h('b', {}, txt), sub ? h('small', {}, sub) : null), abrir ? icon('chevron', { size: 15, strokeWidth: 2.4 }) : null);
    const filas = [];
    for (const a of entra) filas.push(fila('casa', 'Entrada: ' + (a.nombre || 'alojamiento'), a.ciudad || ''));
    for (const a of sale) filas.push(fila('casa', 'Salida: ' + (a.nombre || 'alojamiento'), a.ciudad || ''));
    for (const d of docs.filter((d) => d.tipo === 'Vuelo' || d.tipo === 'Tren' || d.tipo === 'Bus')) filas.push(fila('avion', d.titulo || d.tipo, d.hora || '', () => abrirBillete(d)));
    const resto = acts.filter((a) => !docs.some((d) => d.titulo && a.titulo && d.titulo === a.titulo));
    for (const a of resto.slice(0, 5)) filas.push(fila(/^(Vuelo|Tren|Bus)\b/.test(a.titulo || '') ? 'avion' : 'lugares', a.titulo || 'Actividad', [a.hora, a.duracion ? 'Visita: ' + a.duracion : ''].filter(Boolean).join(' · '), () => verPlan(a)));
    if (resto.length > 5) filas.push(h('small', { class: 'cal2__mas' }, '+ ' + (resto.length - 5) + ' más'));
    const entradas = docs.filter((d) => d.tipo === 'Entrada').length;
    const partes = [
      h('div', { class: 'cal2__pophead' }, h('div', {}, h('b', {}, fmtDateLong(iso)), ciudad ? h('small', {}, ciudad) : null), h('button', { class: 'cal2__x', type: 'button', 'aria-label': 'Cerrar resumen', onClick: cerrar }, icon('cerrar', { size: 16, strokeWidth: 2.6 }))),
      mensajeTecleado(iso),
      esAniversario(iso) ? h('p', { class: 'cal2__si' + (abierto.letras ? '' : ' cal2__si--on') }, 'Claudia y Roberto · ' + (Number(iso.slice(0, 4)) - ANIO_BODA) + ' años desde el sí') : null,
      abierto.escena,
      filas.length ? h('div', { class: 'cal2__filas' }, ...filas) : h('small', { class: 'cal2__vacio' }, 'Nada apuntado todavía para este día.'),
      entradas ? h('small', { class: 'cal2__mas' }, entradas + (entradas === 1 ? ' entrada guardada' : ' entradas guardadas') + ' para este día') : null,
      acts.length ? h('button', { class: 'cal2__ver', type: 'button', onClick: () => openDay(iso) }, 'Ver el día completo', icon('chevron', { size: 14, strokeWidth: 2.6 })) : null
    ];
    panel.replaceChildren(...partes.filter(Boolean));
    panel.hidden = false;
  }
  function cerrar() {
    abierto.iso = abierto.escena = null;
    clearInterval(tecleo);
    panel.hidden = true;
    panel.replaceChildren(); // para también el vídeo
    pintar();
  }
  svgBox.addEventListener('click', (e) => {
    const hit = e.target.closest && e.target.closest('[data-iso]');
    if (hit && Date.now() > anuloClic) resumen(hit.getAttribute('data-iso'));
  });
  // El mes sigue al dedo; al soltar, pasa al siguiente o vuelve a su sitio según lo recorrido o la velocidad.
  let gesto = null;
  let anuloClic = 0;
  svgBox.addEventListener('pointerdown', (e) => {
    if (e.button || gesto) return;
    gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, eje: null, dx: 0, ux: e.clientX, ut: e.timeStamp, v: 0 };
  });
  svgBox.addEventListener('pointermove', (e) => {
    if (!gesto || e.pointerId !== gesto.id) return;
    const dx = e.clientX - gesto.x;
    const dy = e.clientY - gesto.y;
    if (!gesto.eje) {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dx) <= Math.abs(dy)) { gesto = null; return; }
      gesto.eje = 'x';
      gesto.x = e.clientX; // sin salto al empezar a moverse
      document.body.dataset.tocando = '1';
      try { svgBox.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }
    if (e.timeStamp > gesto.ut) gesto.v = 0.6 * ((e.clientX - gesto.ux) / (e.timeStamp - gesto.ut)) + 0.4 * gesto.v;
    gesto.ux = e.clientX;
    gesto.ut = e.timeStamp;
    gesto.dx = dx;
    let p = -dx / svgBox.clientWidth;
    if (!meses[cur + Math.sign(p)]) p *= 0.25; // en los extremos ofrece resistencia
    colocar(Math.max(-1, Math.min(1, p)), false);
  });
  const soltar = (e) => {
    if (!gesto || e.pointerId !== gesto.id) return;
    const f = gesto;
    gesto = null;
    delete document.body.dataset.tocando;
    if (!f.eje) return;
    anuloClic = Date.now() + 350;
    const v = e.timeStamp - f.ut > 90 ? 0 : f.v;
    const pasa = e.type === 'pointerup' && (Math.abs(f.dx) > svgBox.clientWidth * 0.28 || (Math.abs(v) > 0.35 && v * f.dx > 0));
    ir(cur + (pasa ? -Math.sign(f.dx) : 0));
  };
  svgBox.addEventListener('pointerup', soltar);
  svgBox.addEventListener('pointercancel', soltar);
  pintar();
  if (abierto.iso) llenar(abierto.iso);
  // Tras redibujar, la animación sigue donde iba; y las del mes se dejan listas en segundo plano.
  requestAnimationFrame(() => abierto.escena && abierto.escena.seguir && abierto.escena.seguir());
  setTimeout(() => { for (const n of ['despegue', 'aterrizaje', 'beso', 'abrazo']) prepararEscena(n).catch(() => {}); }, 2500);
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
