// Mapa del viaje: lugares, actividades y hoteles con OpenStreetMap (Leaflet).
import { h, icon, toast, fmtDate, todayISO } from '../ui.js';
import { list as storeList, save } from '../store.js';
import { chips } from './common.js';
import { openExternal, directionsUrl } from '../platform.js';
import { searchPlaces } from '../search.js';
import { openDay } from './itinerario.js';

export const meta = { key: 'mapa', label: 'Mapa del viaje', icon: 'mapa' };

const VENDOR = new URL('../../vendor/leaflet/', import.meta.url).href;
let leafletPromise = null;
function loadLeaflet() {
  if (!leafletPromise) {
    if (!document.querySelector('link[data-leaflet]')) {
      document.head.append(h('link', { rel: 'stylesheet', href: VENDOR + 'leaflet.css', 'data-leaflet': '1' }));
    }
    leafletPromise = import(VENDOR + 'leaflet.esm.js');
    leafletPromise.catch(() => (leafletPromise = null));
  }
  return leafletPromise;
}

const LUGAR_EMOJI = { Restaurante: '🍽️', 'Bar / Tapas': '🍷', Atracción: '⭐', Museo: '🏛️', Parque: '🌳', Compras: '🛍️', Playa: '🏖️', Mirador: '👀', Otro: '📍' };
const ACT_EMOJI = { Vuelo: '✈️', Traslado: '🚆', Hotel: '🏨', Cultura: '🏛️', Comida: '🍽️', Paseo: '🚶', Compras: '🛍️', Playa: '🏖️', Otro: '📌' };

let filtro = 'todo';
let dia = '';
let view = null; // { lat, lng, zoom } para conservar la posición entre repintados
let locating = false;

const num = (v) => (v === '' || v == null ? NaN : Number(v));
const hasCoords = (x) => Number.isFinite(num(x.lat)) && Number.isFinite(num(x.lng));

function points() {
  const out = [];
  if (filtro === 'todo' || filtro === 'lugares') {
    for (const l of storeList('lugares')) {
      out.push({ kind: 'lugar', item: l, emoji: LUGAR_EMOJI[l.categoria] || '📍', color: 'coral', title: l.nombre, sub: [l.categoria, l.ciudad].filter(Boolean).join(' · '), lat: num(l.lat), lng: num(l.lng), query: [l.nombre, l.direccion, l.ciudad].filter(Boolean).join(' '), collection: 'lugares' });
    }
  }
  if (filtro === 'todo' || filtro === 'actividades') {
    for (const a of storeList('itinerario')) {
      if (dia && a.fecha !== dia) continue;
      if (!a.lugar && !a.direccion && !hasCoords(a)) continue;
      out.push({ kind: 'actividad', item: a, emoji: ACT_EMOJI[a.categoria] || '📌', color: 'sea', title: a.titulo, sub: [fmtDate(a.fecha), a.hora, a.lugar].filter(Boolean).join(' · '), lat: num(a.lat), lng: num(a.lng), query: [a.lugar, a.direccion].filter(Boolean).join(' '), collection: 'itinerario', fecha: a.fecha, hora: a.hora });
    }
  }
  if (filtro === 'todo' || filtro === 'hoteles') {
    for (const x of storeList('hospedajes')) {
      out.push({ kind: 'hotel', item: x, emoji: '🏨', color: 'plum', title: x.nombre, sub: [x.ciudad, [x.fecha_in, x.fecha_out].filter(Boolean).map(fmtDate).join(' → ')].filter(Boolean).join(' · '), lat: num(x.lat), lng: num(x.lng), query: [x.nombre, x.direccion, x.ciudad].filter(Boolean).join(' '), collection: 'hospedajes' });
    }
  }
  return out;
}

// Busca coordenadas para los sitios que no las tienen (OpenStreetMap, sin clave).
async function geocodeMissing(list, btn) {
  const missing = list.filter((p) => !(Number.isFinite(p.lat) && Number.isFinite(p.lng)) && p.query.trim());
  if (!missing.length) return;
  if (!navigator.onLine) return toast('Necesitas conexión para ubicar los sitios', 'error');
  let ok = 0;
  for (let i = 0; i < missing.length; i++) {
    const p = missing[i];
    if (btn) btn.textContent = 'Ubicando ' + (i + 1) + ' de ' + missing.length + '…';
    try {
      const res = await searchPlaces(p.query);
      const r = res && res[0];
      if (r && Number.isFinite(Number(r.lat))) {
        await save(p.collection, { ...p.item, lat: Number(r.lat), lng: Number(r.lng) });
        ok++;
      }
    } catch (_) {
      /* sigue */
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  toast(ok + ' de ' + missing.length + ' sitios ubicados en el mapa', ok ? 'success' : 'error');
}

export function render() {
  const all = points();
  const located = all.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const missing = all.length - located.length;
  const frag = h('div', { class: 'mapa' });

  frag.append(
    chips(
      [
        { value: 'todo', label: 'Todo' },
        { value: 'lugares', label: '📍 Lugares' },
        { value: 'actividades', label: '🗓️ Actividades' },
        { value: 'hoteles', label: '🏨 Hoteles' },
      ],
      filtro,
      (v) => {
        filtro = v;
        if (v !== 'actividades') dia = '';
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      },
      { className: 'chips--scroll' }
    )
  );

  const fechas = [...new Set(storeList('itinerario').map((a) => a.fecha).filter(Boolean))].sort();
  if (filtro === 'actividades' && fechas.length) {
    frag.append(
      chips(
        [{ value: '', label: 'Todos los días' }, ...fechas.map((f) => ({ value: f, label: (f === todayISO() ? 'Hoy · ' : '') + fmtDate(f) }))],
        dia,
        (v) => {
          dia = v;
          view = null;
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        },
        { className: 'chips--scroll chips--tight' }
      )
    );
  }

  const mapEl = h('div', { class: 'map' }, h('div', { class: 'map__loading' }, 'Cargando mapa…'));
  frag.append(mapEl);

  if (missing) {
    const btn = h('button', { class: 'btn btn--small', type: 'button' }, icon('ubicacion', { size: 16, strokeWidth: 2 }), 'Ubicar ' + missing + (missing === 1 ? ' sitio' : ' sitios') + ' sin coordenadas');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      await geocodeMissing(all, btn);
    });
    frag.append(h('div', { class: 'map__missing' }, h('small', { class: 'muted' }, missing + ' sin ubicar todavía.'), btn));
  }

  const legend = h('div', { class: 'map__legend' }, ...located.slice(0, 60).map((p) => h('button', { class: 'map__item', type: 'button', onClick: () => focus(p) }, h('span', { class: 'map__emo map__emo--' + p.color }, p.emoji), h('span', { class: 'map__itxt' }, h('b', {}, p.title), h('small', {}, p.sub)))));
  if (located.length) frag.append(h('div', { class: 'section__header', style: { marginTop: '16px' } }, 'En el mapa · ' + located.length), h('div', { class: 'list' }, legend));

  let map = null;
  const markers = new Map();
  const focus = (p) => {
    if (!map) return;
    mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    map.setView([p.lat, p.lng], Math.max(map.getZoom(), 16), { animate: true });
    const m = markers.get(p);
    if (m) setTimeout(() => m.openPopup(), 350);
  };

  loadLeaflet()
    .then((L) => {
      if (!mapEl.isConnected) return;
      mapEl.replaceChildren();
      map = L.map(mapEl, { zoomControl: true, attributionControl: true, tap: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(map);

      for (const p of located) {
        const ic = L.divIcon({ className: 'pin pin--' + p.color, html: '<span><i>' + p.emoji + '</i></span>', iconSize: [36, 36], iconAnchor: [18, 34], popupAnchor: [0, -30] });
        const pop = h(
          'div',
          { class: 'pop' },
          h('b', {}, p.title),
          p.sub ? h('small', {}, p.sub) : null,
          h(
            'div',
            { class: 'pop__btns' },
            h('button', { class: 'btn btn--small btn--primary', type: 'button', onClick: () => openExternal(directionsUrl({ lat: p.lat, lng: p.lng, nombre: p.title })) }, 'Cómo llegar'),
            p.kind === 'actividad' ? h('button', { class: 'btn btn--small', type: 'button', onClick: () => openDay(p.fecha) }, 'Ver el día') : null
          )
        );
        markers.set(p, L.marker([p.lat, p.lng], { icon: ic, title: p.title }).bindPopup(pop).addTo(map));
      }

      // Ruta del día (actividades en orden de hora)
      if (filtro === 'actividades' && dia) {
        const path = located.filter((p) => p.kind === 'actividad').sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99')).map((p) => [p.lat, p.lng]);
        if (path.length > 1) L.polyline(path, { color: '#2f5bff', weight: 4, opacity: 0.75, dashArray: '8 8' }).addTo(map);
      }

      if (view) map.setView([view.lat, view.lng], view.zoom);
      else if (located.length) map.fitBounds(L.latLngBounds(located.map((p) => [p.lat, p.lng])).pad(0.2), { maxZoom: 15 });
      else map.setView([41.9, 6.5], 4); // España–Italia–Francia

      map.on('moveend', () => {
        const c = map.getCenter();
        view = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
      });

      const LocateCtl = L.Control.extend({
        onAdd() {
          const b = L.DomUtil.create('button', 'map__locate');
          b.type = 'button';
          b.title = 'Mi ubicación';
          b.innerHTML = '◎';
          L.DomEvent.on(b, 'click', (e) => {
            L.DomEvent.stop(e);
            if (!navigator.geolocation || locating) return;
            locating = true;
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                locating = false;
                const ll = [pos.coords.latitude, pos.coords.longitude];
                L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f5bff', fillOpacity: 1 }).addTo(map);
                map.setView(ll, 16);
              },
              () => {
                locating = false;
                toast('No se pudo obtener tu ubicación', 'error');
              },
              { enableHighAccuracy: true, timeout: 10000 }
            );
          });
          return b;
        },
      });
      new LocateCtl({ position: 'topright' }).addTo(map);
      setTimeout(() => map.invalidateSize(), 60);
    })
    .catch((e) => {
      console.error(e);
      mapEl.replaceChildren(h('div', { class: 'map__loading' }, 'No se pudo cargar el mapa. Revisa la conexión.'));
    });

  return frag;
}

export function subtitle() {
  return 'Lugares, actividades y hoteles';
}
