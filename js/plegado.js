// Desplegables con apertura y cierre suaves (todos los <details> de la app).
const DUR = 260;
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

function animar(det, abrir) {
  const sum = det.querySelector(':scope > summary');
  if (!sum || !det.animate) {
    det.open = abrir;
    return;
  }
  if (det._anim) det._anim.cancel();
  const desde = det.offsetHeight;
  if (abrir) det.open = true;
  const cs = getComputedStyle(det);
  const extra = ['borderTopWidth', 'borderBottomWidth', 'paddingTop', 'paddingBottom'].reduce((n, k) => n + (parseFloat(cs[k]) || 0), 0);
  const hasta = abrir ? det.scrollHeight + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0) : sum.offsetHeight + extra;
  det.style.overflow = 'hidden';
  const a = det.animate({ height: [desde + 'px', hasta + 'px'] }, { duration: DUR, easing: EASE });
  det._anim = a;
  a.onfinish = () => {
    if (det._anim !== a) return;
    det._anim = null;
    det.style.overflow = '';
    if (!abrir) det.open = false;
    // Dentro de una ventana, lo que se acaba de abrir se desplaza hasta quedar entero a la vista.
    else if (det.closest('.sheet')) det.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  // El aviso de cancelación llega tarde: solo cuenta si no hay ya otra animación en marcha.
  a.oncancel = () => {
    if (det._anim !== a) return;
    det._anim = null;
    det.style.overflow = '';
  };
}

export function iniciarPlegado() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('click', (e) => {
    const sum = e.target.closest('summary');
    if (!sum) return;
    const det = sum.parentElement;
    if (!det || det.tagName !== 'DETAILS' || det.dataset.sinAnim != null) return;
    // Los controles dentro del resumen (botones, enlaces) funcionan como siempre.
    if (e.target.closest('button, a, input, select, textarea') && e.target.closest('button, a, input, select, textarea') !== sum) return;
    e.preventDefault();
    const abrir = det._anim ? !det._abriendo : !det.open;
    det._abriendo = abrir;
    animar(det, abrir);
    // Mantener el evento «toggle» para quien lo escucha (grupos que recuerdan si estaban abiertos).
  });
}
