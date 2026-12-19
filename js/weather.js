import { list as storeList } from './store.js';
import { CITY_COUNTRY } from './geo.js';
import { wxKind, wxDesc, wxLegacyIcon } from './wxicons.js';

const CACHE_MS = 30 * 60 * 1000;
const STATIC_COORDS = {
  Lima: { lat: -12.0464, lng: -77.0428 },
  Madrid: { lat: 40.4168, lng: -3.7038 },
  Toledo: { lat: 39.8628, lng: -4.0273 },
  Roma: { lat: 41.9028, lng: 12.4964 },
  Pisa: { lat: 43.7228, lng: 10.4017 },
  Florencia: { lat: 43.7696, lng: 11.2558 },
  'París': { lat: 48.8566, lng: 2.3522 },
  Sevilla: { lat: 37.3891, lng: -5.9845 },
  Valencia: { lat: 39.4699, lng: -0.3763 },
  Venecia: { lat: 45.4408, lng: 12.3155 },
  'Milán': { lat: 45.4642, lng: 9.19 },
  Niza: { lat: 43.7102, lng: 7.262 },
  Lyon: { lat: 45.764, lng: 4.8357 },
  'Bogotá': { lat: 4.711, lng: -74.0721 },
  Barcelona: { lat: 41.3874, lng: 2.1686 },
  Granada: { lat: 37.1773, lng: -3.5986 },
};
function cacheGet(key, { stale = false } = {}) {
  try {
    const raw = localStorage.getItem('weather:' + key);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!stale && Date.now() - o.t > CACHE_MS) return null;
    return o.d;
  } catch (_) {
    return null;
  }
}

function cacheSet(key, d) {
  try {
    localStorage.setItem('weather:' + key, JSON.stringify({ t: Date.now(), d }));
  } catch (_) {
    /* almacenamiento lleno */
  }
}

export function coordsForCity(ciudad) {
  if (!ciudad) return null;
  const l = storeList('lugares').find((x) => x.ciudad === ciudad && x.lat && x.lng);
  if (l) return { lat: l.lat, lng: l.lng };
  return STATIC_COORDS[ciudad] || null;
}

// Coordenadas de cualquier ciudad (tabla fija, lugares guardados o geocoding de Open-Meteo con caché).
export async function resolveCoords(ciudad) {
  const known = coordsForCity(ciudad);
  if (known || !ciudad) return known;
  const key = 'geo:' + ciudad.toLowerCase();
  try {
    const cached = localStorage.getItem(key);
    if (cached) return JSON.parse(cached);
  } catch (_) {
    /* noop */
  }
  try {
    const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&name=' + encodeURIComponent(ciudad));
    if (!res.ok) return null;
    const j = await res.json();
    const r = j.results && j.results[0];
    if (!r) return null;
    const c = { lat: r.latitude, lng: r.longitude };
    try {
      localStorage.setItem(key, JSON.stringify(c));
    } catch (_) {
      /* noop */
    }
    return c;
  } catch (_) {
    return null;
  }
}

function minutesOf(hora) {
  if (!hora) return 0;
  const [hh, mm] = hora.split(':').map(Number);
  return (hh || 0) * 60 + (mm || 0);
}

// Ciudad de salida de un traslado del día («Vuelo Madrid → Lima (LA1603)» → Madrid). Sirve para días sin alojamiento.
export function origenDelDia(fecha) {
  for (const a of storeList('itinerario').filter((i) => i.fecha === fecha)) {
    const m = /^(?:Vuelo|Tren|Bus)\s+(.+?)\s*(?:→|->)\s*(.+?)(?:\s*\(.*)?$/i.exec(a.titulo || '');
    if (m) return m[1].trim();
  }
  return null;
}

function cityFromItinerario(fecha) {
  const origen = origenDelDia(fecha);
  if (origen) return origen;
  const acts = storeList('itinerario').filter((i) => i.fecha === fecha);
  for (const a of acts) {
    const text = (a.lugar || '') + ' ' + (a.direccion || '');
    for (const city of Object.keys(CITY_COUNTRY)) if (text.includes(city)) return city;
  }
  return null;
}

function coveringHospedajes(fecha) {
  return storeList('hospedajes').filter((h) => h.fecha_in && h.fecha_out && h.fecha_in <= fecha && h.fecha_out >= fecha);
}

export function cityForMoment(fecha, nowMin) {
  const hosp = coveringHospedajes(fecha);
  if (!hosp.length) return cityFromItinerario(fecha);
  if (hosp.length === 1) return hosp[0].ciudad;
  const outCity = hosp.reduce((a, b) => (a.fecha_out <= b.fecha_out ? a : b));
  const inCity = hosp.reduce((a, b) => (a.fecha_in >= b.fecha_in ? a : b));
  const vuelo = storeList('documentos').find((d) => d.tipo === 'Vuelo' && d.fecha === fecha && d.hora);
  if (vuelo && vuelo.hora) return nowMin < minutesOf(vuelo.hora) ? outCity.ciudad : inCity.ciudad;
  return inCity.ciudad;
}

export function cityForDay(fecha) {
  const hosp = coveringHospedajes(fecha);
  if (!hosp.length) return cityFromItinerario(fecha);
  if (hosp.length === 1) return hosp[0].ciudad;
  return hosp.reduce((a, b) => (a.fecha_in >= b.fecha_in ? a : b)).ciudad;
}

const horaDe = (t) => Number(String(t).slice(11, 13));
const media = (arr) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : 0);

// Condición real de un tramo de horas (no el «peor código del día», que marcaba lluvia en días soleados).
function ventana(hr, idxs, extra = {}) {
  const precip = idxs.reduce((x, i) => x + (hr.precip[i] || 0), 0);
  return {
    horas: idxs.length,
    precip,
    nubes: media(idxs.map((i) => hr.cloud[i] ?? 0)),
    codigos: idxs.map((i) => hr.code[i]),
    temp: media(idxs.map((i) => hr.temp[i] ?? 15)),
    ...extra,
  };
}

// ahora=true y fecha de hoy: el tiempo de ahora mismo (temperatura actual, día, tarde o noche en esa ciudad).
// Cualquier otro día: la franja de 9 a 19 h, con la máxima y la mínima del día.
export async function forecast(lat, lng, fecha, { ahora = false } = {}) {
  if (lat == null || lng == null || !fecha) return null;
  const key = lat + ',' + lng;
  let data = cacheGet(key);
  if (!data || !data.hourly) {
    try {
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng +
        '&current=temperature_2m,weather_code,is_day,precipitation,cloud_cover' +
        '&hourly=weather_code,temperature_2m,precipitation,cloud_cover,is_day' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=16';
      const res = await fetch(url);
      if (!res.ok) throw new Error('http ' + res.status);
      const j = await res.json();
      data = {
        time: j.daily.time,
        code: j.daily.weather_code,
        tmax: j.daily.temperature_2m_max,
        tmin: j.daily.temperature_2m_min,
        current: j.current || null,
        hourly: j.hourly ? { time: j.hourly.time, code: j.hourly.weather_code, temp: j.hourly.temperature_2m, precip: j.hourly.precipitation, cloud: j.hourly.cloud_cover, day: j.hourly.is_day } : null,
      };
      cacheSet(key, data);
    } catch (_) {
      // Sin conexión: se usa el último dato guardado.
      data = cacheGet(key, { stale: true });
      if (!data) return null;
    }
  }
  const idx = data.time.indexOf(fecha);
  if (idx === -1) return null;
  const hr = data.hourly;
  let kind;
  let temp = null;
  if (hr) {
    const del = hr.time.map((t, i) => (t.slice(0, 10) === fecha ? i : -1)).filter((i) => i >= 0);
    const cur = data.current;
    if (ahora && cur && String(cur.time).slice(0, 10) === fecha) {
      const hNow = horaDe(cur.time);
      const next = del.filter((i) => horaDe(hr.time[i]) >= hNow && horaDe(hr.time[i]) <= hNow + 2);
      const w = ventana(hr, next.length ? next : del.slice(hNow, hNow + 1), {});
      // Lo medido ahora manda sobre lo previsto para las próximas horas.
      w.precip = Math.max(w.precip, (cur.precipitation || 0) * w.horas);
      w.nubes = cur.cloud_cover ?? w.nubes;
      w.noche = cur.is_day === 0;
      w.tarde = cur.is_day === 1 && hNow >= 17;
      w.codigos = [cur.weather_code, ...w.codigos];
      kind = wxKind(w);
      temp = cur.temperature_2m;
    } else {
      const dia = del.filter((i) => horaDe(hr.time[i]) >= 9 && horaDe(hr.time[i]) <= 19);
      kind = wxKind(ventana(hr, dia.length ? dia : del, {}));
    }
  } else {
    // Dato antiguo sin horas: solo el código del día, sin dejar que una llovizna suelta marque «lluvia» en un día cálido.
    const c = data.code[idx];
    kind = c >= 95 ? 'tormenta' : c >= 71 && c <= 77 ? 'nieve' : c === 45 || c === 48 ? 'niebla' : c >= 51 ? 'llovizna' : c === 3 ? 'nublado' : c === 2 ? 'parcial' : 'despejado';
  }
  return { kind, desc: wxDesc(kind), ico: wxLegacyIcon(kind), tmax: data.tmax[idx], tmin: data.tmin[idx], temp, code: data.code[idx] };
}

// Mensajes predeterminados según la temperatura mínima del día.
export function tempAdvice(tmin) {
  const t = Math.round(tmin);
  if (t <= 0) return { text: 'Helada: abrigo grueso, gorro y guantes', level: 'cold' };
  if (t <= 5) return { text: 'Mucho frío: abrigo y bufanda', level: 'cold' };
  if (t <= 11) return { text: 'Fresco: lleva chaqueta', level: 'cool' };
  if (t <= 17) return { text: 'Templado: una capa ligera', level: 'mild' };
  if (t <= 24) return { text: 'Agradable: ropa cómoda', level: 'mild' };
  if (t <= 31) return { text: 'Calor: agua y protección solar', level: 'hot' };
  return { text: 'Mucho calor: evita las horas centrales', level: 'hot' };
}
