// Guía interactiva: recorre la app resaltando cada parte. Se muestra una vez por persona
// y se puede repetir desde Configuración.
import { h, icon } from './ui.js';
import { get as getSetting } from './settings.js';
import { currentUser } from './sync.js';

const STEPS = [
  { title: '¡Hola{name}! 👋', text: 'Te enseño la app en un minuto. Puedes saltar la guía cuando quieras y repetirla desde Configuración.' },
  { route: 'hoy', target: '.hero-card', title: 'Tu viaje de un vistazo', text: 'Cuenta atrás, fechas, ruta y el clima del sitio donde estés. Durante el viaje verás el día en el que vais.' },
  { route: 'hoy', target: '.qa', title: 'Accesos rápidos', text: 'Apunta un gasto, abre la calculadora de soles, mira el mapa o tus entradas con un toque.' },
  { route: 'hoy', target: '.tabbar__inner', title: 'Las secciones', text: 'Hoy, Itinerario, Lugares y Gastos. En «Más» están Reservas, Recordatorios, Equipaje, Notas privadas y Configuración.' },
  { route: 'gastos', target: '.tc-summary-wrap', title: 'Gastos como en Tricount', text: 'Lo que te corresponde a ti, el total del grupo y si debes o te deben. Debajo, cuánto es en soles.' },
  { route: 'gastos', target: '.tabs--main', title: 'Saldos y cómo saldar', text: 'En «Saldos» verás quién debe a quién y podrás marcar un pago como hecho. En «Resumen» está el informe PDF.' },
  { route: 'gastos', target: '.fab', title: 'Añadir un gasto', text: 'Con el botón + apuntas un gasto: a partes iguales, por partes o por importes, y con la foto del recibo.' },
  { route: 'documentos', target: '.toolbar', title: 'Tus reservas', text: 'Toca una reserva para ver la tarjeta de embarque o la entrada. Con «Sin conexión» quedan guardadas en el móvil para el aeropuerto.' },
  { route: 'hoy', target: 'button[aria-label="Pregúntale a Papacito"]', title: 'Papacito', text: 'Tu asistente: pregúntale «¿qué toca mañana?» o «¿quién debe a quién?».' },
  { route: 'hoy', target: 'button[aria-label="Buscar en el viaje"]', title: 'Buscar', text: 'Encuentra cualquier actividad, lugar, gasto o reserva escribiendo una palabra.' },
  { title: '¡Listo! ✈️', text: 'Todo lo que guardes lo ve la familia al momento. ¡Buen viaje!' },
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
      const below = r.bottom + 200 < window.innerHeight;
      card.style.top = below ? r.bottom + 16 + 'px' : '';
      card.style.bottom = below ? '' : Math.max(16, window.innerHeight - r.top + 16) + 'px';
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
  if (tourDone()) return;
  setTimeout(() => {
    if (document.querySelector('.sheet-overlay, .chat-overlay, .docview, .gate')) {
      setTimeout(maybeStartTour, 3000);
      return;
    }
    startTour();
  }, 1500);
}
