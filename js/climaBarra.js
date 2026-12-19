// Temperatura en la cabecera: se ve desde la primera pantalla, en lugar del nombre de la app.
import { h, todayISO, onViewCleanup, addDaysISO } from './ui.js';
import { list as storeList } from './store.js';
import { get as getSetting } from './settings.js';
import { forecast, resolveCoords, cityForMoment, cityForDay } from './weather.js';
import { wxIcon } from './wxicons.js';
import { CITY_COUNTRY } from './geo.js';
import { openExternal } from './platform.js';

let cache = null; // { clave, hoy, a, b, t }

function ciudadDeAhora() {
  const hoy = todayISO();
  const now = new Date();
  const fechas = storeList('itinerario').map((i) => i.fecha).filter(Boolean).sort();
  const ini = getSetting('tripStart') || fechas[0] || null;
  const fin = getSetting('tripEnd') || fechas[fechas.length - 1] || ini;
  const enViaje = ini && hoy >= ini && (!fin || hoy <= fin);
  const ciudad = (enViaje && cityForMoment(hoy, now.getHours() * 60 + now.getMinutes())) || getSetting('homeCity') || 'Lima';
  // «Mañana» usa la ciudad que toca mañana según el plan; si no hay dato, la misma de hoy.
  const manana = (enViaje && cityForDay(addDaysISO(hoy, 1))) || ciudad;
  return { hoy, ciudad, manana };
}

export function chipClima() {
  const { hoy, ciudad, manana } = ciudadDeAhora();
  const ico = h('span', { class: 'clima__ico' });
  const tEl = h('b', { class: 'clima__t' }, 'Tiempo');
  const ciudadEl = h('b', { class: 'clima__city' }, ciudad);
  const hoyV = h('b', {}, '');
  const manV = h('b', {}, '');
  const cols = h(
    'span',
    { class: 'clima__cols' },
    h('span', { class: 'clima__col' }, h('small', {}, 'Hoy'), hoyV),
    h('span', { class: 'clima__col' }, h('small', {}, 'Mañ.'), manV)
  );
  const chip = h(
    'button',
    {
      class: 'clima',
      type: 'button',
      'aria-label': 'Tiempo en ' + ciudad + '. Ver previsión completa',
      onClick: () => {
        const pais = CITY_COUNTRY[ciudad] || '';
        openExternal('https://www.google.com/search?q=' + encodeURIComponent('tiempo en ' + ciudad + (pais ? ' ' + pais : '')));
      },
    },
    ico,
    tEl,
    ciudadEl,
    cols
  );
  const pintar = (a, b) => {
    if (!a) return;
    ico.replaceChildren(wxIcon(a.kind, 26));
    const t0 = a.temp != null ? a.temp : a.tmax;
    tEl.textContent = Math.round(t0) + '°';
    const rango = (x) => (x ? Math.round(x.tmin) + '/' + Math.round(x.tmax) : '—');
    hoyV.textContent = rango(a);
    manV.textContent = rango(b);
    chip.classList.add('clima--ok');
    const noche = /^noche/.test(a.kind);
    const frio = t0 < 18 || /lluvia|llovizna|nublado|niebla|nieve|aguanieve|tormenta/.test(a.kind);
    chip.classList.toggle('clima--night', noche);
    chip.classList.toggle('clima--cool', !noche && frio);
    ajustar();
  };
  // El nombre de la ciudad siempre va completo: si no cabe en una fila, el chip pasa a dos filas.
  const ajustar = () => {
    chip.classList.remove('clima--2f');
    if (ciudadEl.scrollWidth > ciudadEl.clientWidth + 1) chip.classList.add('clima--2f');
    if (typeof window.__midirBarra === 'function') window.__midirBarra();
  };
  if (typeof ResizeObserver !== 'undefined') {
    let ancho = 0;
    const ro = new ResizeObserver(() => {
      const w = chip.parentElement ? chip.parentElement.clientWidth : 0;
      if (w && w !== ancho) {
        ancho = w;
        ajustar();
      }
    });
    queueMicrotask(() => chip.parentElement && ro.observe(chip.parentElement));
    onViewCleanup(() => ro.disconnect());
  }
  const clave = ciudad + '|' + manana;
  if (cache && cache.clave === clave && cache.hoy === hoy) pintar(cache.a, cache.b);
  if (!cache || cache.clave !== clave || cache.hoy !== hoy || Date.now() - cache.t > 10 * 60 * 1000) {
    let vivo = true;
    onViewCleanup(() => (vivo = false));
    const dia = (c, f, o) => resolveCoords(c).then((co) => (co ? forecast(co.lat, co.lng, f, o) : null));
    Promise.all([dia(ciudad, hoy, { ahora: true }), dia(manana, addDaysISO(hoy, 1)).catch(() => null)])
      .then(([a, b]) => {
        if (!a) return;
        cache = { clave, hoy, a, b, t: Date.now() };
        if (vivo) pintar(a, b);
      })
      .catch(() => {});
  }
  return chip;
}
