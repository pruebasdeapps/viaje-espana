// Guía interactiva: recorre la app resaltando cada parte. Se muestra una vez por persona
// y se puede repetir desde Configuración.
import { h, icon } from './ui.js';
import { get as getSetting } from './settings.js';
import { currentUser } from './sync.js';

const STEPS = [
  { title: '¡Hola{name}!', text: 'Te enseño la app en un minuto. Puedes saltar la guía cuando quieras y repetirla desde Configuración.' },
  { route: 'hoy', target: '.hm-count', title: 'La cuenta atrás', text: 'Los días que faltan y el calendario del viaje. Toca un día marcado para ver qué hay previsto.' },
  { route: 'hoy', target: '.clima', title: 'El tiempo', text: 'La temperatura de la ciudad donde estés, con la mínima y la máxima de hoy y de mañana.' },
  { route: 'hoy', target: '.tabbar__inner', title: 'Las secciones', text: 'Inicio, Plan, Gastos y Más. Pulsa o desliza el dedo por la barra. Con el + añades cualquier cosa.' },
  { route: 'gastos', target: '.tabs--main', title: 'Tus gastos', text: 'En «Gastos» están ordenados por semanas, en «Saldos» ves a quién debes o quién te debe, y en «Resumen» tienes las categorías y tu informe PDF.' },
  { route: 'mas', target: '.list', title: 'Entradas y check-in', text: 'Tus entradas y billetes, el check-in de los vuelos y el seguro. Las entradas guardadas se abren también sin conexión.' },
  { route: 'hoy', target: 'button[aria-label="Buscar en el viaje"]', title: 'Buscar', text: 'Encuentra cualquier actividad, lugar, gasto o reserva escribiendo una palabra.' },
  { title: '¡Listo!', text: 'Tus cambios se guardan solos en todos tus dispositivos. ¡Buen viaje!' },
];

const key = () => 'viaje.tourDone.' + ((currentUser() && currentUser().id) || getSetting('currentPerson') || 'local');

export function tourDone() {
  try {
    return localStorage.getItem(key()) === '1';
  } catch (_) {
    return true;
  }
}

function markDone() {
  try {
    localStorage.setItem(key(), '1');
  } catch (_) {
    /* noop */
  }
}

let active = false;

export function startTour() {
  if (active) return;
  active = true;
  let i = 0;
  const startHash = location.hash || '#/hoy';
  const spot = h('div', { class: 'tour__spot' });
  const card = h('div', { class: 'tour__card', role: 'dialog', 'aria-live': 'polite' });
  const root = h('div', { class: 'tour' }, spot, card);
  document.body.append(root);

  const end = () => {
    markDone();
    active = false;
    root.remove();
    window.removeEventListener('resize', place);
    if (location.hash !== startHash) location.hash = startHash;
  };

  const place = () => {
    const st = STEPS[i];
    const el = st.target ? document.querySelector(st.target) : null;
    if (el) {
      const r = el.getBoundingClientRect();
      const pad = 6;
      Object.assign(spot.style, { display: 'block', top: r.top - pad + 'px', left: r.left - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
      // Debajo si cabe, encima si cabe, y si no, pegada al borde inferior: nunca se corta.
      const alto = card.offsetHeight;
      const top = r.bottom + 16 + alto < window.innerHeight - 16 ? r.bottom + 16 : r.top - 16 - alto > 16 ? r.top - 16 - alto : window.innerHeight - alto - 16;
      card.style.top = Math.max(16, top) + 'px';
      card.style.bottom = '';
      card.classList.remove('tour__card--center');
      root.classList.remove('tour--dim');
    } else {
      root.classList.add('tour--dim');
      spot.style.display = 'none';
      card.style.top = '';
      card.style.bottom = '';
      card.classList.add('tour__card--center');
    }
  };

  const show = () => {
    const st = STEPS[i];
    const go = () => {
      const el = st.target ? document.querySelector(st.target) : null;
      if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' in window ? 'instant' : 'auto' });
      setTimeout(place, 80);
    };
    if (st.route && location.hash.replace(/^#\/?/, '').split('/')[0] !== st.route) {
      location.hash = '#/' + st.route;
      setTimeout(go, 450);
    } else go();
    const name = getSetting('currentPerson') ? ', ' + getSetting('currentPerson') : '';
    card.replaceChildren(
      h('div', { class: 'tour__step' }, i + 1 + ' / ' + STEPS.length),
      h('b', { class: 'tour__title' }, st.title.replace('{name}', name)),
      h('p', { class: 'tour__text' }, st.text),
      h(
        'div',
        { class: 'tour__btns' },
        i < STEPS.length - 1 ? h('button', { class: 'link-btn', type: 'button', onClick: end }, 'Saltar guía') : h('span'),
        h(
          'div',
          { class: 'row-actions' },
          i > 0 ? h('button', { class: 'btn btn--small', type: 'button', onClick: () => { i--; show(); } }, 'Atrás') : null,
          h(
            'button',
            { class: 'btn btn--small btn--primary', type: 'button', onClick: () => (i < STEPS.length - 1 ? (i++, show()) : end()) },
            i < STEPS.length - 1 ? 'Siguiente' : 'Empezar',
            i < STEPS.length - 1 ? icon('chevron', { size: 15, strokeWidth: 2.6 }) : null
          )
        )
      ),
      h('div', { class: 'tour__dots' }, ...STEPS.map((_, k) => h('i', { class: k === i ? 'on' : '' })))
    );
  };
  window.addEventListener('resize', place);
  show();
}

// Arranca sola la primera vez de cada persona
export function maybeStartTour() {
  try {
    if (sessionStorage.getItem('viaje.verComo')) return; // probando como otro usuario: sin guía
  } catch {}
  if (tourDone()) return;
  setTimeout(() => {
    if (document.querySelector('.sheet-overlay, .chat-overlay, .docview, .gate')) {
      setTimeout(maybeStartTour, 3000);
      return;
    }
    startTour();
  }, 1500);
}
