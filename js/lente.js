// Refracción tipo «lupa» de Liquid Glass: el fondo se curva en los bordes del cristal.
// Usa un filtro SVG (feDisplacementMap) como backdrop-filter. Lo dibujan los navegadores con motor Chromium
// (Chrome, Edge, Samsung Internet, Opera…) en Android, Windows y Mac. En iPhone y iPad todos los navegadores
// usan el motor de Safari, que no admite este filtro: ahí se queda el cristal con desenfoque, brillo y sombra.
import { nivelCristal } from './cristal.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const OBJETIVOS = ['.tabbar__inner', '.appbar .nav-btn--icon', '.appbar .clima', '.sheet', '.toast', '.tabs:not(.tabs--main)', '.hm-tile', '.hm-count', '.list', '.grupo-res', '.opt', '.ppick-sel', '.card', '.budget', '.title-add'];
let raiz = null;
let n = 0;
const vivos = new Map(); // id del filtro → elemento

export function lenteDisponible() {
  const ua = navigator.userAgent;
  const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return !ios && !!window.chrome && typeof CSS !== 'undefined' && CSS.supports('backdrop-filter', 'url(#a)');
}

// Mapa de desplazamiento: rojo = horizontal, verde = vertical (128 = sin mover).
// El borde del cristal empuja los píxeles hacia dentro, como el canto de una lente.
function mapa(w, h, radio) {
  const esc = 0.5;
  const W = Math.max(8, Math.round(w * esc));
  const H = Math.max(8, Math.round(h * esc));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const hx = W / 2, hy = H / 2;
  const r = Math.min(radio * esc, hx, hy);
  const bisel = Math.max(4, Math.min(Math.min(hy, hx) * 0.9, 18));
  const sdf = (x, y) => {
    const qx = Math.abs(x - hx) - (hx - r);
    const qy = Math.abs(y - hy) - (hy - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d = -sdf(px, py); // distancia al borde, positiva dentro
      let dx = 0, dy = 0;
      if (d > 0 && d < bisel) {
        const gx = sdf(px + 1, py) - sdf(px - 1, py);
        const gy = sdf(px, py + 1) - sdf(px, py - 1);
        const len = Math.hypot(gx, gy) || 1;
        const k = Math.pow(1 - d / bisel, 2.2);
        dx = (gx / len) * k;
        dy = (gy / len) * k;
      }
      const i = (y * W + x) * 4;
      img.data[i] = 128 + dx * 127;
      img.data[i + 1] = 128 + dy * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function filtroPara(el) {
  const w = el.offsetWidth, hh = el.offsetHeight;
  if (w < 8 || hh < 8) return;
  const clave = w + 'x' + hh;
  if (el._lente === clave + ':' + nivelCristal()) return;
  const radio = parseFloat(getComputedStyle(el).borderTopLeftRadius) || hh / 2;
  const t = nivelCristal() / 100;
  const id = el._lenteId || (el._lenteId = 'lente' + ++n);
  vivos.set(id, el);
  let f = raiz.querySelector('#' + id);
  if (f) f.remove();
  f = document.createElementNS(SVGNS, 'filter');
  f.setAttribute('id', id);
  f.setAttribute('filterUnits', 'userSpaceOnUse');
  f.setAttribute('primitiveUnits', 'userSpaceOnUse');
  f.setAttribute('x', '0');
  f.setAttribute('y', '0');
  f.setAttribute('width', w);
  f.setAttribute('height', hh);
  f.setAttribute('color-interpolation-filters', 'sRGB');
  const img = document.createElementNS(SVGNS, 'feImage');
  img.setAttribute('href', mapa(w, hh, radio));
  img.setAttribute('x', '0');
  img.setAttribute('y', '0');
  img.setAttribute('width', w);
  img.setAttribute('height', hh);
  img.setAttribute('preserveAspectRatio', 'none');
  img.setAttribute('result', 'mapa');
  const blur = document.createElementNS(SVGNS, 'feGaussianBlur');
  blur.setAttribute('in', 'SourceGraphic');
  blur.setAttribute('stdDeviation', (3 + 6 * t).toFixed(1));
  blur.setAttribute('result', 'suave');
  const disp = document.createElementNS(SVGNS, 'feDisplacementMap');
  disp.setAttribute('in', 'suave');
  disp.setAttribute('in2', 'mapa');
  disp.setAttribute('scale', String(Math.round(Math.min(hh, 60) * (0.45 + 0.75 * t))));
  disp.setAttribute('xChannelSelector', 'R');
  disp.setAttribute('yChannelSelector', 'G');
  disp.setAttribute('result', 'curvo');
  const sat = document.createElementNS(SVGNS, 'feColorMatrix');
  sat.setAttribute('in', 'curvo');
  sat.setAttribute('type', 'saturate');
  sat.setAttribute('values', (1.4 + 0.6 * t).toFixed(2));
  f.append(img, blur, disp, sat);
  raiz.append(f);
  el.style.setProperty('backdrop-filter', 'url(#' + id + ')', 'important');
  el.style.setProperty('-webkit-backdrop-filter', 'url(#' + id + ')', 'important');
  el._lente = clave + ':' + nivelCristal();
}

function aplicar() {
  // Quitar los filtros de elementos que ya no están en pantalla.
  for (const [id, el] of vivos) if (!el.isConnected) { vivos.delete(id); const f = raiz.querySelector('#' + id); if (f) f.remove(); }
  for (const sel of OBJETIVOS) document.querySelectorAll(sel).forEach(filtroPara);
}

export function iniciarLente() {
  if (!lenteDisponible()) return;
  document.documentElement.classList.add('con-lente');
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  raiz = document.createElementNS(SVGNS, 'defs');
  svg.append(raiz);
  document.body.append(svg);
  let pend = false;
  const programar = () => {
    if (pend) return;
    pend = true;
    requestAnimationFrame(() => {
      pend = false;
      aplicar();
    });
  };
  new MutationObserver(programar).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', programar);
  window.addEventListener('viaje:cristal', programar);
  programar();
}
