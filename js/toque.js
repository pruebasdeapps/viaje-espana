// Toque de cristal (estilo Liquid Glass): al pulsar, el elemento se hincha un poco y un brillo sigue al dedo.
// Funciona en todos los navegadores, iPhone incluido.
const SEL = '.row--link, .grupo-res__head, .opt__head, .ppick-sel__head, .hm-tile, .hm-bill, .hm-after__row, .btn, .emochip, .ppick__item, .nav-btn--icon, .clima, .title-add, .tabs__btn, .catdet__pago, .bar-item--tap, .copybtn, .daystrip__day, .cfg-btn, .report-btn, .tab__plus';
let activo = null;

function poner(el, x, y) {
  const r = el.getBoundingClientRect();
  el.style.setProperty('--px', ((x - r.left) / r.width) * 100 + '%');
  el.style.setProperty('--py', ((y - r.top) / r.height) * 100 + '%');
}

export function iniciarToque() {
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = e.target.closest(SEL);
      if (!el) return;
      activo = el;
      poner(el, e.clientX, e.clientY);
      if (getComputedStyle(el).position === 'static') el.classList.add('lg-rel');
      el.classList.add('lg-toque');
    },
    { passive: true }
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if (activo) poner(activo, e.clientX, e.clientY);
    },
    { passive: true }
  );
  const fin = () => {
    if (!activo) return;
    const el = activo;
    activo = null;
    el.classList.add('lg-suelta');
    el.classList.remove('lg-toque');
    setTimeout(() => el.classList.remove('lg-suelta'), 380);
  };
  document.addEventListener('pointerup', fin, { passive: true });
  document.addEventListener('pointercancel', fin, { passive: true });
  window.addEventListener('scroll', fin, { passive: true });
}
