// Recordatorios: automáticos (actividades, vuelos, hoteles) y personalizados.
// Avisan dentro de la app y se pueden pasar al calendario del móvil con alarma.
import { h, icon, toast, openForm, confirmDialog, attachContextMenu, fmtDate, todayISO, localISO } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { get as getSetting, set as setSetting } from '../settings.js';
import { section, row, list, empty, switchEl } from './common.js';
import { openDay } from './itinerario.js';

export const meta = { key: 'recordatorios', label: 'Recordatorios', icon: 'reloj' };

const SHOWN_KEY = 'viaje.remindersShown';
const me = () => getSetting('currentPerson') || '';
const pad = (n) => String(n).padStart(2, '0');

function at(fecha, hora) {
  const d = new Date(fecha + 'T' + (hora || '09:00') + ':00');
  return isNaN(d) ? null : d;
}

function forMe(personas) {
  const p = me();
  if (!p || !personas || !personas.length) return true;
  return personas.includes(p);
}

// Lista unificada de recordatorios (ordenada por fecha de aviso)
export function allReminders({ includePast = false } = {}) {
  const out = [];
  const minAct = Number(getSetting('reminderMin') ?? 30);
  const hFlight = Number(getSetting('flightReminderH') ?? 3);
  const disabled = new Set(getSetting('remindersOff') || []);

  if (getSetting('remindActivities') !== false) {
    for (const a of storeList('itinerario')) {
      if (!a.fecha || !a.hora || a.hecho) continue;
      const when = at(a.fecha, a.hora);
      if (!when) continue;
      const alert = new Date(when.getTime() - minAct * 60000);
      out.push({ id: 'act:' + a.id, kind: 'Actividad', icon: 'calendario', color: 'sea', titulo: a.titulo, detalle: [a.lugar, a.hora].filter(Boolean).join(' · '), when, alert, go: () => openDay(a.fecha) });
    }
  }
  if (getSetting('remindFlights') !== false) {
    for (const d of storeList('documentos')) {
      if (!d.fecha || !d.hora || !['Vuelo', 'Tren', 'Bus'].includes(d.tipo)) continue;
      if (d.asignado && !forMe([d.asignado])) continue;
      const when = at(d.fecha, d.hora);
      if (!when) continue;
      const alert = new Date(when.getTime() - (d.tipo === 'Vuelo' ? hFlight : 1) * 3600000);
      out.push({ id: 'doc:' + d.id, kind: d.tipo, icon: d.tipo === 'Vuelo' ? 'avion' : 'tren', color: 'plum', titulo: (d.tipo === 'Vuelo' ? 'Sal hacia el aeropuerto · ' : 'Sal hacia la estación · ') + d.titulo, detalle: [d.numero ? 'Ref ' + d.numero : '', d.ubicacion].filter(Boolean).join(' · '), when, alert, go: () => (location.hash = '#/documentos') });
    }
  }
  if (getSetting('remindHotels') !== false) {
    for (const x of storeList('hospedajes')) {
      if (x.fecha_in) {
        const when = at(x.fecha_in, '15:00');
        out.push({ id: 'in:' + x.id, kind: 'Check-in', icon: 'casa', color: 'teal', titulo: 'Check-in · ' + x.nombre, detalle: [x.ciudad, x.direccion].filter(Boolean).join(' · '), when, alert: new Date(when.getTime() - 2 * 3600000), go: () => (location.hash = '#/hospedajes') });
      }
      if (x.fecha_out) {
        const when = at(x.fecha_out, '11:00');
        out.push({ id: 'out:' + x.id, kind: 'Check-out', icon: 'maleta', color: 'sun', titulo: 'Check-out · ' + x.nombre, detalle: 'Revisa que no se quede nada en la habitación', when, alert: new Date(when.getTime() - 90 * 60000), go: () => (location.hash = '#/hospedajes') });
      }
    }
  }
  for (const r of storeList('recordatorios')) {
    if (!r.fecha || !forMe(r.para)) continue;
    const when = at(r.fecha, r.hora);
    if (!when) continue;
    const alert = new Date(when.getTime() - (Number(r.antes) || 0) * 60000);
    out.push({ id: 'rec:' + r.id, kind: 'Personal', icon: 'reloj', color: 'coral', titulo: r.titulo, detalle: [r.nota, r.para && r.para.length ? 'Para: ' + r.para.join(', ') : ''].filter(Boolean).join(' · '), when, alert, custom: r });
  }
  const now = Date.now();
  return out
    .filter((r) => !disabled.has(r.id))
    .filter((r) => includePast || r.when.getTime() > now - 3600000)
    .sort((a, b) => a.alert - b.alert);
}

// ---------- Avisos dentro de la app ----------
function shown() {
  try {
    return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) || '[]'));
  } catch (_) {
    return new Set();
  }
}
function markShown(set) {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...set].slice(-400)));
  } catch (_) {
    /* noop */
  }
}

async function notify(r) {
  const body = [r.when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), r.detalle].filter(Boolean).join(' · ');
  try {
    if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(r.titulo, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: r.id });
      return;
    }
  } catch (_) {
    /* sigue con el aviso en pantalla */
  }
  showBanner(r, body);
}

function showBanner(r, body) {
  const el = h(
    'div',
    { class: 'reminder-banner', role: 'alert' },
    h('span', { class: 'reminder-banner__ic' }, icon('reloj', { size: 20, strokeWidth: 2.2 })),
    h('div', { class: 'reminder-banner__txt' }, h('b', {}, r.titulo), h('small', {}, body)),
    h('button', { class: 'nav-btn', type: 'button', onClick: () => el.remove() }, 'OK')
  );
  el.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    el.remove();
    if (r.go) r.go();
  });
  document.body.append(el);
  navigator.vibrate && navigator.vibrate([60, 40, 60]);
  setTimeout(() => el.remove(), 20000);
}

let ticker = null;
export function startReminderLoop() {
  if (ticker) return;
  const check = () => {
    const seen = shown();
    const now = Date.now();
    let changed = false;
    for (const r of allReminders()) {
      const t = r.alert.getTime();
      if (t <= now && now - t < 30 * 60000 && !seen.has(r.id + '@' + t)) {
        seen.add(r.id + '@' + t);
        changed = true;
        notify(r);
      }
    }
    if (changed) markShown(seen);
  };
  ticker = setInterval(check, 30000);
  setTimeout(check, 4000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
}

export async function askNotifications() {
  if (!('Notification' in window)) {
    toast('Este móvil no permite avisos de la web; usa «Pasar al calendario»', 'info');
    return false;
  }
  const p = await Notification.requestPermission();
  toast(p === 'granted' ? 'Avisos activados' : 'Avisos no permitidos', p === 'granted' ? 'success' : 'error');
  return p === 'granted';
}

// ---------- Calendario (.ics con alarma) ----------
function icsDate(d) {
  return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
}
const esc = (s) => String(s || '').replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

export function remindersICS(items) {
  const stamp = icsDate(new Date());
  const ev = items.map((r) => {
    const mins = Math.max(0, Math.round((r.when - r.alert) / 60000));
    return [
      'BEGIN:VEVENT',
      'UID:viaje-' + r.id.replace(/[^a-z0-9-]/gi, '') + '@viaje-espana',
      'DTSTAMP:' + stamp,
      'DTSTART:' + icsDate(r.when),
      'DTEND:' + icsDate(new Date(r.when.getTime() + 30 * 60000)),
      'SUMMARY:' + esc(r.titulo),
      'DESCRIPTION:' + esc(r.detalle),
      'BEGIN:VALARM',
      'TRIGGER:-PT' + mins + 'M',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + esc(r.titulo),
      'END:VALARM',
      'END:VEVENT',
    ].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Viaje a Espana//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Viaje', ...ev, 'END:VCALENDAR'].join('\r\n');
}

export async function exportToCalendar(items) {
  const future = items.filter((r) => r.when.getTime() > Date.now());
  if (!future.length) return toast('No hay recordatorios futuros', 'info');
  const blob = new Blob([remindersICS(future)], { type: 'text/calendar' });
  const file = new File([blob], 'recordatorios-viaje.ics', { type: 'text/calendar' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Recordatorios del viaje' });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: 'recordatorios-viaje.ics' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Abre el archivo descargado para añadirlos a tu calendario', 'success');
}

// ---------- Formulario ----------
function fields() {
  return [
    { name: 'titulo', label: 'Recordar', required: true, section: 'Recordatorio', placeholder: 'Ej.: Cambiar dinero' },
    { name: 'fecha', label: 'Fecha', type: 'date', required: true, section: 'Cuándo' },
    { name: 'hora', label: 'Hora', type: 'time', section: 'Cuándo' },
    { name: 'antes', label: 'Avisar antes', type: 'select', options: [{ value: '0', label: 'A la hora' }, { value: '15', label: '15 min antes' }, { value: '30', label: '30 min antes' }, { value: '60', label: '1 hora antes' }, { value: '180', label: '3 horas antes' }, { value: '1440', label: '1 día antes' }], section: 'Cuándo' },
    { name: 'para', label: 'Para quién (vacío = todos)', type: 'people', options: getSetting('people') || [] },
    { name: 'nota', label: 'Nota', type: 'textarea', rows: 2, section: 'Detalles' },
    { name: 'id', type: 'hidden' },
  ];
}

export function create() {
  openForm({
    title: 'Nuevo recordatorio',
    values: { fecha: todayISO(), antes: '0', para: me() ? [me()] : [] },
    fields: fields(),
    onSubmit: async (data) => {
      await save('recordatorios', data);
      toast('Recordatorio guardado', 'success');
    },
  });
}

function edit(r) {
  openForm({
    title: 'Editar recordatorio',
    values: r,
    fields: fields(),
    onSubmit: async (data) => {
      await save('recordatorios', data);
      toast('Guardado', 'success');
    },
    onDelete: async () => {
      if (!(await confirmDialog('¿Eliminar «' + r.titulo + '»?'))) return false;
      await remove(r.id);
      toast('Eliminado', 'success');
      return true;
    },
  });
}

export function primaryAction() {
  return { icon: 'plus', label: 'Nuevo recordatorio', onClick: create };
}

export function subtitle() {
  const n = allReminders().length;
  return n ? n + ' próximos' : 'Nada pendiente';
}

function whenLabel(d) {
  const iso = localISO(d);
  const hoy = todayISO();
  const t = pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (iso === hoy) return 'Hoy · ' + t;
  return fmtDate(iso) + ' · ' + t;
}

export function reminderRow(r, { compact = false } = {}) {
  const el = row({
    iconName: r.icon,
    iconColor: r.color,
    title: r.titulo,
    sub: (compact ? '' : r.kind + ' · ') + 'aviso ' + whenLabel(r.alert),
    note: compact ? null : r.detalle || null,
    wrap: !compact,
    onClick: () => (r.custom ? edit(r.custom) : r.go ? r.go() : null),
  });
  if (!compact) {
    attachContextMenu(el, () => [
      r.custom ? { icon: 'lapiz', label: 'Editar', onClick: () => edit(r.custom) } : null,
      {
        icon: 'tache',
        label: 'No avisarme de este',
        onClick: () => {
          setSetting('remindersOff', [...(getSetting('remindersOff') || []), r.id]);
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        },
      },
      { icon: 'calendario', label: 'Pasar al calendario', onClick: () => exportToCalendar([r]) },
    ]);
  }
  return el;
}

export function render() {
  const items = allReminders();
  const frag = h('div', {});
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  frag.append(
    h(
      'div',
      { class: 'card remind-head' },
      h('div', { class: 'remind-head__txt' }, h('b', {}, 'Avisos del viaje'), h('small', {}, 'Para no perder ningún vuelo, check-in o entrada. Lo más fiable es pasarlos al calendario del móvil: avisa aunque la app esté cerrada.')),
      h(
        'div',
        { class: 'row-actions' },
        h('button', { class: 'btn btn--primary btn--small', type: 'button', onClick: () => exportToCalendar(items) }, icon('calendario', { size: 16, strokeWidth: 2 }), 'Pasar todo al calendario'),
        perm !== 'granted' && perm !== 'unsupported' ? h('button', { class: 'btn btn--small', type: 'button', onClick: async () => { await askNotifications(); window.dispatchEvent(new HashChangeEvent('hashchange')); } }, 'Activar avisos en la app') : null
      )
    )
  );
  if (!items.length) {
    frag.append(empty('reloj', 'No hay recordatorios próximos. Se crean solos con las actividades, vuelos y hoteles que tengan fecha y hora.', 'Nuevo recordatorio', create));
  } else {
    const groups = new Map();
    for (const r of items) {
      const k = localISO(r.alert);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    for (const [k, rs] of groups) frag.append(section(k === todayISO() ? 'Hoy' : fmtDate(k), list(...rs.map((r) => reminderRow(r)))));
  }
  frag.append(
    section(
      'Qué me avisa',
      list(
        row({ iconName: 'calendario', iconColor: 'sea', title: 'Actividades del itinerario', sub: (getSetting('reminderMin') ?? 30) + ' min antes', accessory: switchEl(getSetting('remindActivities') !== false, (v) => setSetting('remindActivities', v), 'Avisar de actividades del itinerario') }),
        row({ iconName: 'avion', iconColor: 'plum', title: 'Vuelos y trenes', sub: 'Vuelos ' + (getSetting('flightReminderH') ?? 3) + ' h antes · trenes 1 h antes', accessory: switchEl(getSetting('remindFlights') !== false, (v) => setSetting('remindFlights', v), 'Avisar de vuelos y trenes') }),
        row({ iconName: 'casa', iconColor: 'teal', title: 'Check-in y check-out', sub: 'Check-in 15:00 · check-out 11:00', accessory: switchEl(getSetting('remindHotels') !== false, (v) => setSetting('remindHotels', v), 'Avisar de check-in y check-out') }),
        row({
          iconName: 'reloj',
          iconColor: 'gray',
          title: 'Antelación de actividades',
          detail: (getSetting('reminderMin') ?? 30) + ' min',
          chevron: true,
          onClick: () => {
            const opts = [10, 15, 30, 45, 60, 90];
            import('../ui.js').then(({ actionSheet }) =>
              actionSheet({ title: 'Avisar antes de cada actividad', items: opts.map((m) => ({ label: m + ' minutos', onClick: () => { setSetting('reminderMin', m); window.dispatchEvent(new HashChangeEvent('hashchange')); } })) })
            );
          },
        }),
        (getSetting('remindersOff') || []).length
          ? row({ iconName: 'refrescar', iconColor: 'gray', title: 'Volver a avisarme de todo', sub: (getSetting('remindersOff') || []).length + ' desactivados', onClick: () => { setSetting('remindersOff', []); window.dispatchEvent(new HashChangeEvent('hashchange')); } })
          : null
      ),
      'Los avisos dentro de la app salen mientras está abierta. Los del calendario funcionan siempre.'
    )
  );
  return frag;
}
