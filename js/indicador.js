// Pestañas con indicador que se desliza (Gastos/Saldos/Resumen, Mis gastos/Gastos de todos, repartos…).
// Las vistas se vuelven a pintar al cambiar de pestaña, así que se recuerda dónde estaba el indicador y se anima desde ahí.
const previo = new Map();
let pendiente = false;

function clave(t) {
  return [...t.querySelectorAll(':scope > .tabs__btn')].map((b) => b.textContent.trim()).join('|');
}

function pintar(t) {
  const on = t.querySelector(':scope > .tabs__btn--on');
  if (!on || !on.offsetWidth) return;
  const main = t.classList.contains('tabs--main');
  const w = on.offsetWidth;
  const left = main ? on.offsetLeft + w * 0.18 : on.offsetLeft;
  const width = main ? w * 0.64 : w;
  let ind = t.querySelector(':scope > .tabs__ind');
  const k = clave(t);
  if (!ind) {
    ind = document.createElement('span');
    ind.className = 'tabs__ind';
    ind.setAttribute('aria-hidden', 'true');
    const p = previo.get(k);
    ind.style.transition = 'none';
    ind.style.left = (p ? p.left : left) + 'px';
    ind.style.width = (p ? p.width : width) + 'px';
    t.prepend(ind);
    t.classList.add('has-ind');
    void ind.offsetWidth;
    ind.style.transition = '';
  }
  if (ind.style.left !== left + 'px' || ind.style.width !== width + 'px') {
    ind.style.left = left + 'px';
    ind.style.width = width + 'px';
  }
  previo.set(k, { left, width });
}

function revisar() {
  pendiente = false;
  document.querySelectorAll('.tabs').forEach(pintar);
}

function programar() {
  if (pendiente) return;
  pendiente = true;
  requestAnimationFrame(revisar);
}

export function iniciarIndicadores() {
  new MutationObserver(programar).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('toggle', programar, true);
  window.addEventListener('resize', programar);
  programar();
}
