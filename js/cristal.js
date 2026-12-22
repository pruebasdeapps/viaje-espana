// Nivel de cristal (0 = sólido, 100 = muy transparente). Se aplica con variables CSS en toda la app.
import { get } from './settings.js';

const DE_NOMBRE = { baja: 15, media: 55, alta: 90 };

export function nivelCristal() {
  const n = get('transparenciaNivel');
  if (typeof n === 'number' && n >= 0 && n <= 100) return n;
  return DE_NOMBRE[get('transparencia')] ?? 55;
}

export function aplicarCristal(nivel = nivelCristal()) {
  const t = Math.max(0, Math.min(100, nivel)) / 100;
  const r = document.documentElement.style;
  r.setProperty('--lg-a', (0.92 - 0.8 * t).toFixed(3));
  r.setProperty('--lg-blur', (8 + 14 * t).toFixed(1) + 'px');
  r.setProperty('--lg-sat', Math.round(140 + 80 * t) + '%');
  r.setProperty('--lg-hoja', (0.97 - 0.42 * t).toFixed(3));
  r.setProperty('--lg-tarj', (1 - 0.5 * t).toFixed(3));
  r.setProperty('--lg-fondo', (0.3 + 0.7 * t).toFixed(3));
  document.documentElement.setAttribute('data-glass', t < 0.34 ? 'baja' : t < 0.7 ? 'media' : 'alta');
  window.dispatchEvent(new Event('viaje:cristal'));
}
