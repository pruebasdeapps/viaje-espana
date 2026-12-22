// Barra inferior: se puede pulsar y, sin soltar, deslizar el dedo por los botones.
// El botón que queda bajo el dedo se agranda; al soltar, se abre ese.
let inicio = null;
let movido = false;
let actual = null;

function tabEn(x, y) {
  const el = document.elementFromPoint(x, y);
  return el ? el.closest('#tabbar .tab') : null;
}

function marcar(tab) {
  if (tab === actual) return;
  if (actual) actual.classList.remove('tab--hover');
  actual = tab;
  if (actual) {
    actual.classList.add('tab--hover');
    if (navigator.vibrate) try { navigator.vibrate(6); } catch (_) {}
  }
}

function terminar(nav) {
  nav.classList.remove('tabbar--arrastre');
  marcar(null);
  inicio = null;
  movido = false;
}

export function iniciarTabDeslizar() {
  const nav = document.getElementById('tabbar');
  if (!nav || nav._deslizar) return;
  nav._deslizar = true;
  nav.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      inicio = { x: t.clientX, y: t.clientY };
      movido = false;
      marcar(tabEn(t.clientX, t.clientY));
      nav.classList.add('tabbar--arrastre');
    },
    { passive: true }
  );
  nav.addEventListener(
    'touchmove',
    (e) => {
      if (!inicio) return;
      const t = e.touches[0];
      if (!movido && Math.hypot(t.clientX - inicio.x, t.clientY - inicio.y) > 6) movido = true;
      if (movido) {
        e.preventDefault(); // que la página no se mueva mientras se elige
        // Se sigue el dedo en horizontal aunque se salga un poco de la barra.
        const r = nav.getBoundingClientRect();
        const y = Math.min(r.bottom - 10, Math.max(r.top + 10, t.clientY));
        marcar(tabEn(t.clientX, y));
      }
    },
    { passive: false }
  );
  nav.addEventListener(
    'touchend',
    (e) => {
      if (!inicio) return;
      const elegido = actual;
      const fueArrastre = movido;
      terminar(nav);
      if (!fueArrastre) return; // un toque normal lo atiende el clic de siempre
      e.preventDefault(); // evita el clic sintético sobre el botón donde empezó el dedo
      if (!elegido) return;
      if (elegido.tagName === 'A') {
        const destino = elegido.getAttribute('href');
        if (destino && location.hash !== destino) location.hash = destino;
      } else {
        elegido.click();
      }
    },
    { passive: false }
  );
  nav.addEventListener('touchcancel', () => terminar(nav), { passive: true });
}
