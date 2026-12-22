// Aplica el tema antes de pintar (evita parpadeo). Archivo aparte para permitir una CSP estricta.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('viaje.settings.v1') || '{}');
    var t = s.designV2 && (s.theme === 'dark' || s.theme === 'system') ? s.theme : 'light';
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.setAttribute('data-glass', s.transparencia === 'baja' || s.transparencia === 'alta' ? s.transparencia : 'media');
  } catch (e) {}
})();
