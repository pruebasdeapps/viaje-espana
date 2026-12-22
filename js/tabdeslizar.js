// Barra inferior: se puede pulsar y, sin soltar, deslizar el dedo por los botones.
// El botón que queda bajo el dedo se agranda; al soltar, se abre ese.
let inicio = null;
let movido = false;
let actual = null;
let lupa = null;

// Lupa de cristal que sigue al dedo (como la barra de iOS 26) y agranda los iconos que tiene cerca, como un dock.
function moverLupa(nav, x) {
  const inner = nav.querySelector('.tabbar__inner');
  if (!inner) return;
  if (!lupa || lupa.parentElement !== inner) {
    lupa = document.createElement('span');
    lupa.className = 'tabbar__lupa';
    lupa.setAttribute('aria-hidden', 'true');
    inner.append(lupa);
    requestAnimationFrame(() => lupa && lupa.classList.add('tabbar__lupa--on'));
  }
  const r = inner.getBoundingClientRect();
  const w = 76;
  const left = Math.max(-6, Math.min(r.width - w + 6, x - r.left - w / 2));
  lupa.style.transform = 'translateX(' + left + 'px)';
  for (const t of inner.querySelectorAll('.tab')) {
    const tr = t.getBoundingClientRect();
    const d = Math.abs(tr.left + tr.width / 2 - x);
    const k = Math.max(0, 1 - d / 80);
    t.style.setProperty('--lupa', (1 + 0.42 * k * k).toFixed(3));
  }
}

function quitarLupa(nav, destino) {
  const inner = nav.querySelector('.tabbar__inner');
  if (inner) inner.querySelectorAll('.tab').forEach((t) => t.style.removeProperty('--lupa'));
  if (!lupa) return;
  const l = lupa;
  lupa = null;
  if (destino && inner) {
    const r = inner.getBoundingClientRect();
    const tr = destino.getBoundingClientRect();
    l.style.transition = 'transform .28s cubic-bezier(.2, 1.3, .4, 1), opacity .3s ease .15s';
    l.style.transform = 'translateX(' + (tr.left + tr.width / 2 - r.left - 38) + 'px)';
  }
  l.classList.remove('tabbar__lupa--on');
  setTimeout(() => l.remove(), 450);
}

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
      moverLupa(nav, t.clientX);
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
      moverLupa(nav, t.clientX);
    },
    { passive: false }
  );
  nav.addEventListener(
    'touchend',
    (e) => {
      if (!inicio) return;
      const elegido = actual;
      const fueArrastre = movido;
      quitarLupa(nav, elegido);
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
  nav.addEventListener('touchcancel', () => { quitarLupa(nav, null); terminar(nav); }, { passive: true });
}
