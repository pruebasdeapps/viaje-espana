const CACHE = 'viaje-v151';
const SHARE = 'viaje-share';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './css/rediseno.css',
  './js/app.js',
  './js/config.js',
  './js/db.js',
  './js/icons.js',
  './js/ui.js',
  './js/plegable.js',
  './js/wxicons.js',
  './img/brujula.svg',
  './js/store.js',
  './js/sync.js',
  './js/storage.js',
  './js/settings.js',
  './js/profiles.js',
  './js/split.js',
  './js/fx.js',
  './js/device.js',
  './js/media.js',
  './js/tour.js',
  './js/celebra.js',
  './media/despegue.mp4',
  './media/despegue.webp',
  './media/aterrizaje.mp4',
  './media/aterrizaje.webp',
  './media/abrazo.mp4',
  './media/abrazo.webp',
  './media/beso.mp4',
  './media/beso.webp',
  './js/search.js',
  './js/theme-boot.js',
  './js/modules/recordatorios.js',
  './js/modules/mapa.js',
  './js/modules/calculadora.js',
  './js/modules/presupuesto.js',
  './js/modules/informe.js',
  './vendor/jspdf.min.mjs',
  './js/docviewer.js',
  './js/cartera.js',
  './js/modules/cartera.js',
  './js/modules/compartido.js',
  './js/frases.js',
  './js/modules/frases.js',
  './vendor/fflate.min.mjs',
  './vendor/bwip.min.mjs',
  './vendor/pdfjs/pdf.min.mjs',
  './vendor/pdfjs/pdf.worker.min.mjs',
  './js/platform.js',
  './js/geo.js',
  './js/weather.js',
  './js/climaBarra.js',
  './js/indicador.js',
  './js/plegado.js',
  './js/tabdeslizar.js',
  './js/barra.js',
  './js/cristal.js',
  './js/lente.js',
  './js/toque.js',
  './js/bienvenida.js',
  './js/saludo.js',
  './js/aerolineas.js',
  './js/justificantes.js',
  './js/checkin.js',
  './img/aerolineas/latam.png',
  './img/aerolineas/easyjet.png',
  './img/aerolineas/ryanair.png',
  './img/aerolineas/vueling.png',
  './js/seed.js',
  './js/modules/common.js',
  './js/modules/hoy.js',
  './js/modules/itinerario.js',
  './js/modules/lugares.js',
  './js/modules/gastos.js',
  './js/modules/hospedajes.js',
  './js/modules/mas.js',
  './js/modules/seguro.js',
  './js/modules/anadir.js',
  './js/modules/conexion.js',
  './js/modules/documentos.js',
  './js/modules/notas.js',
  './js/modules/enlaces.js',
  './js/modules/ajustes.js',
  './js/modules/buscar.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// "Compartir hacia la app": el sistema envía los archivos por POST. Se guardan en el móvil
// y se abre la pantalla que pregunta qué son.
async function handleShare(request) {
  try {
    const form = await request.formData();
    // Cualquier web puede enviar un formulario aquí: solo se aceptan los tipos y tamaños de la app.
    const vale = (f) => /^(application\/(pdf|vnd\.apple\.pkpass|octet-stream)|image\/(?!svg)[a-z0-9.+-]+)?$/i.test(f.type) && f.size > 0 && f.size <= 25 * 1024 * 1024;
    const files = form.getAll('archivos').filter((f) => f && typeof f === 'object' && 'size' in f && vale(f)).slice(0, 20);
    const cache = await caches.open(SHARE);
    let n = 0;
    for (const f of files) {
      await cache.put(
        new Request(self.registration.scope + '__shared/' + Date.now() + '-' + n++),
        new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'archivo') } })
      );
    }
  } catch (e) {
    /* si falla, igualmente se abre la app */
  }
  return Response.redirect(self.registration.scope + 'index.html#/compartido', 303);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'POST') {
    const u = new URL(request.url);
    if (u.origin === self.location.origin && u.pathname.endsWith('/share-target')) event.respondWith(handleShare(request));
    return;
  }
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && url.pathname.endsWith('/sw.js')) return;

  if (sameOrigin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) {
          fetch(request)
            .then((res) => res.ok && caches.open(CACHE).then((c) => c.put(request, res.clone())))
            .catch(() => {});
          return cached;
        }
        return fetch(request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(request, copy));
            }
            return res;
          })
          .catch(() => (request.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
      })
    );
    return;
  }

  event.respondWith(fetch(request).catch(() => Response.error()));
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});
