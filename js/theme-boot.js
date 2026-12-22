// Aplica el tema antes de pintar (evita parpadeo). Archivo aparte para permitir una CSP estricta.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('viaje.settings.v1') || '{}');
    var t = s.designV2 && (s.theme === 'dark' || s.theme === 'system') ? s.theme : 'light';
    document.documentElement.setAttribute('data-theme', t);
    var n = typeof s.transparenciaNivel === 'number' ? s.transparenciaNivel : ({ baja: 15, media: 55, alta: 90 })[s.transparencia] || 55;
    var g = Math.max(0, Math.min(100, n)) / 100, r = document.documentElement.style;
    r.setProperty('--lg-a', (0.92 - 0.8 * g).toFixed(3));
    r.setProperty('--lg-blur', (8 + 14 * g).toFixed(1) + 'px');
    r.setProperty('--lg-sat', Math.round(140 + 80 * g) + '%');
    r.setProperty('--lg-hoja', (0.97 - 0.42 * g).toFixed(3));
    r.setProperty('--lg-tarj', (1 - 0.5 * g).toFixed(3));
    r.setProperty('--lg-fondo', (0.3 + 0.7 * g).toFixed(3));
    document.documentElement.setAttribute('data-glass', g < 0.34 ? 'baja' : g < 0.7 ? 'media' : 'alta');
  } catch (e) {}
})();
