// La app solo funciona en su dirección oficial (o en local). Cualquier otra copia, como la de GitHub Pages,
// no tiene las cabeceras de seguridad: se manda a la buena. Dentro de un marco ajeno tampoco se muestra.
(function () {
  var h = location.hostname;
  var oficial = 'viaje-espana-ashy.vercel.app';
  var local = h === 'localhost' || h === '127.0.0.1';
  if (h !== oficial && !local && !/^viaje-espana-[a-z0-9-]+-cbs-56be\.vercel\.app$/.test(h)) {
    document.documentElement.style.display = 'none';
    location.replace('https://' + oficial + '/');
  } else if (window.top !== window.self) {
    document.documentElement.style.display = 'none';
  }
})();

// Aplica el tema antes de pintar (evita parpadeo). Archivo aparte para permitir una CSP estricta.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('viaje.settings.v1') || '{}');
    var t = s.designV2 && (s.theme === 'dark' || s.theme === 'system') ? s.theme : 'light';
    document.documentElement.setAttribute('data-theme', t);
    var n = typeof s.transparenciaNivel === 'number' ? s.transparenciaNivel : ({ baja: 15, media: 55, alta: 90 })[s.transparencia] || 55;
    var g = Math.max(0, Math.min(100, n)) / 100, r = document.documentElement.style;
    r.setProperty('--lg-a', (0.95 - 0.93 * g).toFixed(3));
    r.setProperty('--lg-blur', (20 - 15 * g).toFixed(1) + 'px');
    r.setProperty('--lg-sat', Math.round(150 + 70 * g) + '%');
    r.setProperty('--lg-hoja', (0.99 - 0.17 * g).toFixed(3));
    r.setProperty('--lg-tarj', (1 - 0.78 * g).toFixed(3));
    r.setProperty('--lg-fondo', (0.15 + 0.85 * g).toFixed(3));
    document.documentElement.setAttribute('data-glass', g < 0.34 ? 'baja' : g < 0.7 ? 'media' : 'alta');
  } catch (e) {}
})();
