// Frases útiles en inglés e italiano: sin conexión, sin APIs.
import { h, icon, toast, enterOverlay, closeTopOverlay } from '../ui.js';
import { get as getSetting, set as setSetting } from '../settings.js';
import { section, row, list, empty, chips } from './common.js';
import { CATS, FRASES } from '../frases.js';
import { cityForMoment } from '../weather.js';
import { CITY_COUNTRY } from '../geo.js';

export const meta = { key: 'frases', label: 'Frases útiles', icon: 'idioma' };

const LANGS = { en: { label: 'Inglés', tts: 'en-GB', key: 'en', pron: 'pen' }, it: { label: 'Italiano', tts: 'it-IT', key: 'it', pron: 'pit' } };
let lang = null;
let cat = 'Todas';
let query = '';

function defaultLang() {
  try {
    const hoy = new Date();
    const f = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    const c = cityForMoment(f, hoy.getHours() * 60 + hoy.getMinutes());
    if (c && CITY_COUNTRY[c] === 'Italia') return 'it';
  } catch (_) {
    /* ignore */
  }
  return 'en';
}
const favs = () => new Set(getSetting('frasesFav') || []);
function toggleFav(id) {
  const s = favs();
  s.has(id) ? s.delete(id) : s.add(id);
  setSetting('frasesFav', [...s]);
  return s.has(id);
}

function speak(text, code) {
  if (!('speechSynthesis' in window)) return toast('Este móvil no puede leer en voz alta', 'info');
  const voices = speechSynthesis.getVoices();
  const base = code.slice(0, 2);
  const voice = voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(code.toLowerCase())) || voices.find((v) => v.lang.toLowerCase().startsWith(base));
  if (!voice && voices.length) return toast('Tu móvil no tiene voz en ' + (base === 'it' ? 'italiano' : 'inglés'), 'info');
  const u = new SpeechSynthesisUtterance(text.split(' / ')[0]);
  u.lang = voice ? voice.lang : code;
  if (voice) u.voice = voice;
  u.rate = 0.9;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

// Frase a pantalla completa, para enseñársela a alguien
function openBig(f) {
  const L = LANGS[lang];
  let fav = favs().has(f.id);
  const favBtn = h('button', { class: 'frase-big__btn', type: 'button', onClick: () => { fav = toggleFav(f.id); paint(); window.dispatchEvent(new HashChangeEvent('hashchange')); } });
  const paint = () => {
    favBtn.replaceChildren(icon(fav ? 'estrellaLlena' : 'estrella', { size: 20, strokeWidth: 2 }), fav ? 'Favorita' : 'Guardar como favorita');
    favBtn.setAttribute('aria-pressed', fav ? 'true' : 'false');
  };
  paint();
  const el = h(
    'div',
    { class: 'frase-big', role: 'dialog', 'aria-label': 'Frase a pantalla completa' },
    h('button', { class: 'cartera__close', type: 'button', 'aria-label': 'Cerrar', onClick: () => closeTopOverlay() }, icon('cerrar', { size: 20, strokeWidth: 2.4 })),
    h('div', { class: 'frase-big__body' },
      h('div', { class: 'frase-big__tr', lang: L.key }, f[L.key]),
      h('div', { class: 'frase-big__pron' }, f[L.pron]),
      h('div', { class: 'frase-big__es' }, f.es)
    ),
    h('div', { class: 'frase-big__actions' },
      'speechSynthesis' in window ? h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => speak(f[L.key], L.tts) }, icon('idioma', { size: 18, strokeWidth: 2 }), 'Escuchar') : null,
      favBtn
    )
  );
  let sy = 0;
  el.addEventListener('touchstart', (e) => { sy = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => { if (e.changedTouches[0].clientY - sy > 120) closeTopOverlay(); }, { passive: true });
  document.body.append(el);
  document.body.classList.add('modal-open');
  enterOverlay(el);
}

export function title() {
  return 'Frases útiles';
}
export function subtitle() {
  return '';
}

export function render() {
  if (!lang) lang = defaultLang();
  const L = LANGS[lang];
  const fav = favs();
  const q = query.trim().toLowerCase();
  const cats = ['Todas', ...(fav.size ? ['Favoritas'] : []), ...CATS];
  if (!cats.includes(cat)) cat = 'Todas';
  let items = FRASES;
  if (cat === 'Favoritas') items = items.filter((f) => fav.has(f.id));
  else if (cat !== 'Todas') items = items.filter((f) => f.cat === cat);
  if (q) items = items.filter((f) => (f.es + ' ' + f[L.key]).toLowerCase().includes(q));

  const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Buscar una frase', 'aria-label': 'Buscar una frase', value: query, onInput: (e) => {
    query = e.target.value;
    rerender();
    setTimeout(() => {
      const i = document.querySelector('.view-host .search');
      if (i) { i.focus(); i.setSelectionRange(query.length, query.length); }
    }, 0);
  } });
  const seg = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Idioma' },
    ...Object.entries(LANGS).map(([k, v]) => h('button', { type: 'button', class: k === lang ? 'active' : '', 'aria-pressed': k === lang ? 'true' : 'false', onClick: () => { lang = k; rerender(); } }, v.label))
  );

  const frag = document.createDocumentFragment();
  frag.append(seg, h('div', { style: { height: '10px' } }), search, h('div', { style: { height: '8px' } }), chips(cats, cat, (v) => { cat = v; rerender(); }, { className: 'chips--scroll' }));
  if (cat === 'Salud y emergencias') frag.append(h('p', { class: 'frases-tip' }, 'Emergencias en toda la Unión Europea (España, Italia, Francia): 112.'));
  if (!items.length) {
    frag.append(empty('idioma', cat === 'Favoritas' ? 'Aún no tienes favoritas.' : 'No hay frases con esa búsqueda.'));
    return frag;
  }
  const byCat = new Map();
  items.forEach((f) => { if (!byCat.has(f.cat)) byCat.set(f.cat, []); byCat.get(f.cat).push(f); });
  for (const [c, fs] of byCat) {
    frag.append(
      section(
        c,
        list(
          ...fs.map((f) =>
            row({
              title: f[L.key],
              sub: f.es,
              note: f[L.pron],
              wrap: true,
              chevron: true,
              onClick: () => openBig(f),
            })
          )
        ),
        c === CATS[0] ? 'La pronunciación es aproximada, pensada para hispanohablantes.' : null
      )
    );
  }
  return frag;
}
