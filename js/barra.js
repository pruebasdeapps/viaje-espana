// Barra inferior: siempre pegada al borde de abajo de lo que se ve, y escondida cuando no se usa.
// Safari puede dejar los elementos «fijos» descolocados tras el teclado o al plegar sus barras:
// aquí se mide dónde está de verdad y se corrige.

const REPOSO = 3500; // ms sin tocar ni deslizar antes de esconderse
let nav = null;
let ajuste = 0;
let hasta = 0;
let vivo = false;
let reloj = null;
let altoMax = 0;

function colocar() {
  const v = window.visualViewport;
  if (!v) return;
  const zoom = v.scale > 1.01;
  altoMax = Math.max(altoMax, v.height);
  const a = document.activeElement;
  const teclado = !zoom && v.height < altoMax * 0.78 && !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  nav.classList.toggle('tabbar--teclado', teclado);
  const natural = nav.getBoundingClientRect().bottom - ajuste;
  const nuevo = zoom || teclado ? 0 : Math.round(v.offsetTop + v.height - natural);
  if (Math.abs(nuevo - ajuste) > 1) {
    ajuste = nuevo;
    nav.style.setProperty('--barra-y', nuevo + 'px');
  }
}
// Vigila unos instantes después de cada cambio (el navegador anima sus propias barras).
function vigilar() {
  hasta = performance.now() + 700;
  if (vivo) return;
  vivo = true;
  const paso = () => {
    colocar();
    if (performance.now() < hasta) requestAnimationFrame(paso);
    else vivo = false;
  };
  requestAnimationFrame(paso);
}

// Si la página no se puede deslizar, la barra se queda a la vista: no habría forma natural de recuperarla.
const puedeEsconderse = () => document.documentElement.scrollHeight > innerHeight + 60 && !document.querySelector('.tour, .tabbar--arrastre') && !nav.contains(document.activeElement);
function mostrar() {
  nav.classList.remove('tabbar--oculta');
  clearTimeout(reloj);
  reloj = setTimeout(() => (puedeEsconderse() ? nav.classList.add('tabbar--oculta') : mostrar()), REPOSO);
}

export function iniciarBarra() {
  nav = document.getElementById('tabbar');
  if (!nav || nav._barra) return;
  nav._barra = true;
  const v = window.visualViewport;
  const ambos = () => {
    vigilar();
    mostrar();
  };
  addEventListener('scroll', ambos, { passive: true });
  for (const e of ['pointerdown', 'keydown', 'mousemove']) document.addEventListener(e, mostrar, { passive: true, capture: true });
  for (const e of ['resize', 'pageshow', 'hashchange']) addEventListener(e, ambos);
  addEventListener('orientationchange', () => {
    altoMax = 0;
    ambos();
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ambos());
  document.addEventListener('focusin', vigilar);
  document.addEventListener('focusout', vigilar);
  if (v) {
    v.addEventListener('resize', vigilar);
    v.addEventListener('scroll', vigilar);
  }
  ambos();
}
