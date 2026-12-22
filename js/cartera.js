// Cartera: entradas y billetes a pantalla completa, sobre fondo blanco, con la pantalla
// encendida. Desliza a los lados para cambiar de entrada y hacia abajo para cerrar.
// Los archivos se leen del móvil (sin conexión) y, si faltan, se descargan una vez.
import { h, icon, toast, enterOverlay, closeTopOverlay, fmtDate } from './ui.js';
import { getArchivoBlob } from './modules/documentos.js';
import { openFile, loadPdfJs } from './docviewer.js';
import { checkinUrl, checkinTexto } from './aerolineas.js';
import { abrirCheckinCopiando } from './checkin.js';

export const nombreEntrada = (d) => (/^entrada/i.test(d.titulo || '') ? d.titulo : (d.tipo === 'Entrada' ? 'Entrada ' : '') + (d.titulo || ''));

const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export function diaLabel(fecha) {
  if (!fecha) return '';
  const hoy = new Date();
  const man = new Date(hoy.getTime() + 86400000);
  if (fecha === iso(hoy)) return 'Hoy';
  if (fecha === iso(man)) return 'Mañana';
  return fmtDate(fecha);
}

// `datos(d, aviso)` dibuja los datos de la entrada: se muestran si su archivo no se puede abrir.
export function openWallet(docs, start = 0, datos = null) {
  const items = docs.filter((d) => d.archivo);
  if (!items.length) return toast('No hay archivos para mostrar', 'info');
  let i = typeof start === 'number' ? start : items.indexOf(start);
  i = Math.min(Math.max(i, 0), items.length - 1);
  let token = 0;
  let lock = null;
  const urls = [];

  const title = h('div', { class: 'cartera__title' });
  const count = h('div', { class: 'cartera__count' });
  const stage = h('div', { class: 'cartera__stage' });
  const acciones = h('div', { class: 'cartera__acts' });
  const dots = h('div', { class: 'cartera__dots', 'aria-hidden': 'true' });
  const overlay = h(
    'div',
    { class: 'cartera', role: 'dialog', 'aria-label': 'Cartera' },
    h(
      'div',
      { class: 'cartera__head' },
      h('button', { class: 'cartera__close', type: 'button', 'aria-label': 'Cerrar cartera', onClick: () => closeTopOverlay() }, icon('cerrar', { size: 20, strokeWidth: 2.4 })),
      h('div', { class: 'cartera__who' }, title, count),
      acciones
    ),
    stage,
    items.length > 1 ? dots : null
  );

  const acquire = async () => {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
    } catch (_) {
      lock = null;
    }
  };
  const onVis = () => document.visibilityState === 'visible' && acquire();
  document.addEventListener('visibilitychange', onVis);
  overlay._onClose = () => {
    document.removeEventListener('visibilitychange', onVis);
    try {
      lock && lock.release();
    } catch (_) {
      /* ignore */
    }
    urls.forEach((u) => URL.revokeObjectURL(u));
  };

  async function show(n) {
    i = n;
    const my = ++token;
    const d = items[i];
    title.textContent = nombreEntrada(d);
    count.textContent = [diaLabel(d.fecha), d.hora, items.length > 1 ? i + 1 + ' de ' + items.length : ''].filter(Boolean).join(' · ');
    acciones.replaceChildren(...(d.tipo === 'Vuelo' && checkinUrl(d) ? [h('button', { class: 'btn btn--small', type: 'button', title: checkinTexto(d), onClick: () => abrirCheckinCopiando(d, checkinUrl(d)) }, 'Check-in')] : []));
    dots.replaceChildren(...items.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
    stage.scrollTop = 0;
    stage.replaceChildren(h('div', { class: 'cartera__msg' }, 'Abriendo…'));
    let blob;
    try {
      blob = await getArchivoBlob(d);
    } catch (e) {
      if (my === token) stage.replaceChildren(datos ? datos(d, e.message) : h('div', { class: 'cartera__msg' }, e.message || 'No se pudo abrir'));
      return;
    }
    if (my !== token) return;
    const tipo = d.archivo_tipo || (blob.type === 'application/pdf' ? 'pdf' : /^image\//.test(blob.type) ? 'imagen' : 'otro');
    if (tipo === 'imagen') {
      const u = URL.createObjectURL(blob);
      urls.push(u);
      stage.replaceChildren(h('img', { class: 'cartera__img', src: u, alt: nombreEntrada(d) }));
    } else if (tipo === 'pdf') {
      await renderPdf(blob, my, d.pagina || 0);
    } else {
      stage.replaceChildren(
        h(
          'div',
          { class: 'cartera__msg' },
          h('p', {}, 'Este archivo se abre en el visor del pase.'),
          h('button', { class: 'btn btn--primary', type: 'button', onClick: () => openFile(blob, { tipo, nombre: d.archivo_nombre || d.titulo }) }, 'Abrir')
        )
      );
    }
  }

  async function renderPdf(blob, my, pagina = 0) {
    try {
      const pdfjs = await loadPdfJs();
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
      if (my !== token) return;
      const wrap = h('div', { class: 'cartera__pages' });
      stage.replaceChildren(wrap);
      const cssW = stage.clientWidth || window.innerWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      for (let n = 1; n <= doc.numPages; n++) {
        if (pagina && n !== pagina) continue;
        const page = await doc.getPage(n);
        if (my !== token) return;
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (cssW / base.width) * dpr });
        const c = h('canvas', { class: 'cartera__pdf' });
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        c.style.width = cssW + 'px';
        c.style.height = Math.floor(vp.height / dpr) + 'px';
        wrap.append(c);
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#ffffff' }).promise;
      }
    } catch (e) {
      console.error(e);
      if (my === token) stage.replaceChildren(h('div', { class: 'cartera__msg' }, 'No se pudo abrir el PDF aquí.'));
    }
  }

  // Gestos: lados = cambiar, abajo = cerrar
  let sx = 0, sy = 0, t0 = 0, multi = false;
  stage.addEventListener('touchstart', (e) => {
    multi = e.touches.length > 1;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    t0 = Date.now();
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => { if (e.touches.length > 1) multi = true; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (multi) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    if (Date.now() - t0 > 700) return;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      const next = i + (dx < 0 ? 1 : -1);
      if (next >= 0 && next < items.length) show(next);
    } else if (dy > 120 && dy > Math.abs(dx) * 1.6 && stage.scrollTop <= 0) {
      closeTopOverlay();
    }
  }, { passive: true });

  document.body.append(overlay);
  document.body.classList.add('modal-open');
  enterOverlay(overlay);
  acquire();
  show(i);
}
