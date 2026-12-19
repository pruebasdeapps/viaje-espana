// Temperatura en la cabecera: se ve desde la primera pantalla, en lugar del nombre de la app.
import { h, todayISO, onViewCleanup, addDaysISO } from './ui.js';
import { list as storeList } from './store.js';
import { get as getSetting } from './settings.js';
import { forecast, resolveCoords, cityForMoment } from './weather.js';
import { wxIcon } from './wxicons.js';
import { CITY_COUNTRY } from './geo.js';
import { openExternal } from './platform.js';

let cache = null; // { ciudad, hoy, a, b, t }

function ciudadDeAhora() {
  const hoy = todayISO();
  const now = new Date();
  const fechas = storeList('itinerario').map((i) => i.fecha).filter(Boolean).sort();
  const ini = getSetting('tripStart') || fechas[0] || null;
  const fin = getSetting('tripEnd') || fechas[fechas.length - 1] || ini;
  const enViaje = ini && hoy >= ini && (!fin || hoy <= fin);
  return { hoy, ciudad: (enViaje && cityForMoment(hoy, now.getHours() * 60 + now.getMinutes())) || getSetting('homeCity') || 'Lima' };
}

export function chipClima() {
  const { hoy, ciudad } = ciudadDeAhora();
  const ico = h('span', { class: 'clima__ico' });
  const tEl = h('b', { class: 'clima__t' }, 'Tiempo');
  const ciudadEl = h('b', { class: 'clima__city' }, ciudad);
  const hoyEl = h('small', {}, '');
  const manEl = h('small', {}, '');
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
    h('span', { class: 'clima__mid' }, ciudadEl, hoyEl, manEl)
  );
  const pintar = (a, b) => {
    if (!a) return;
    ico.replaceChildren(wxIcon(a.kind, 30));
    tEl.textContent = Math.round(a.temp != null ? a.temp : a.tmax) + '°';
    const rango = (x) => Math.round(x.tmin) + '°/' + Math.round(x.tmax) + '°';
    hoyEl.replaceChildren(h('span', { class: 'clima__lb' }, 'Hoy '), document.createTextNode(rango(a)));
    manEl.replaceChildren(h('span', { class: 'clima__lb' }, 'Mañana '), h('span', { class: 'clima__lbs' }, 'Mañ. '), document.createTextNode(b ? rango(b) : '—'));
    chip.classList.add('clima--ok');
  };
  if (cache && cache.ciudad === ciudad && cache.hoy === hoy) pintar(cache.a, cache.b);
  if (!cache || cache.ciudad !== ciudad || cache.hoy !== hoy || Date.now() - cache.t > 10 * 60 * 1000) {
    let vivo = true;
    onViewCleanup(() => (vivo = false));
    resolveCoords(ciudad)
      .then((c) => (c ? Promise.all([forecast(c.lat, c.lng, hoy, { ahora: true }), forecast(c.lat, c.lng, addDaysISO(hoy, 1)).catch(() => null)]) : [null, null]))
      .then(([a, b]) => {
        if (!a) return;
        cache = { ciudad, hoy, a, b, t: Date.now() };
        if (vivo) pintar(a, b);
      })
      .catch(() => {});
  }
  return chip;
}
