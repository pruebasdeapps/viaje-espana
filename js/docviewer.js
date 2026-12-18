// Visor de documentos dentro de la app (funciona sin conexión):
//  · .pkpass  → tarjeta del pase con su código (QR, PDF417, Aztec o Code128)
//  · PDF      → páginas renderizadas con pdf.js (todas, con zoom)
//  · imágenes → a pantalla completa
import { h, icon, toast, enterOverlay, closeTopOverlay } from './ui.js';
import { isIOS } from './platform.js';

const VENDOR = new URL('../vendor/', import.meta.url).href;

function shell(title, { onShare, extra } = {}) {
  const urls = [];
  const overlay = h('div', { class: 'docview' });
  const close = () => {
    urls.forEach((u) => URL.revokeObjectURL(u));
    closeTopOverlay();
  };
  const body = h('div', { class: 'docview__body' });
  overlay.append(
    h(
      'div',
      { class: 'docview__head' },
      h('button', { class: 'nav-btn docview__close', type: 'button', onClick: close }, icon('chevronL', { size: 22, strokeWidth: 2.4 }), 'Volver'),
      h('div', { class: 'docview__title' }, title || 'Documento'),
      h('div', { class: 'docview__tools' }, extra || null, onShare ? h('button', { class: 'nav-btn nav-btn--icon docview__btn', type: 'button', 'aria-label': 'Compartir o guardar', onClick: onShare }, icon('compartir', { size: 20, strokeWidth: 2 })) : null)
    ),
    body
  );
  document.body.append(overlay);
  document.body.classList.add('modal-open');
  enterOverlay(overlay);
  return { overlay, body, track: (u) => (urls.push(u), u) };
}

async function shareBlob(blob, name, type) {
  try {
    const file = new File([blob], name, { type: type || blob.type || 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------------- Imágenes ----------------
export function openImage(blob, { nombre = 'Imagen' } = {}) {
  const v = shell(nombre, { onShare: () => shareBlob(blob, nombre, blob.type) });
  const url = v.track(URL.createObjectURL(blob));
  v.body.classList.add('docview__body--img');
  v.body.append(h('img', { class: 'docview__img', src: url, alt: nombre }));
}

// ---------------- PDF ----------------
let pdfjsPromise = null;
export function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(VENDOR + 'pdfjs/pdf.min.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = VENDOR + 'pdfjs/pdf.worker.min.mjs';
      return m;
    });
    pdfjsPromise.catch(() => (pdfjsPromise = null));
  }
  return pdfjsPromise;
}

export async function openPdf(blob, { nombre = 'Documento.pdf', pagina = 0 } = {}) {
  let zoom = 1;
  const zoomLabel = h('span', { class: 'docview__zoom' }, '100%');
  const v = shell(nombre, {
    onShare: () => shareBlob(blob, /\.pdf$/i.test(nombre) ? nombre : nombre + '.pdf', 'application/pdf'),
    extra: h(
      'span',
      { class: 'docview__zoomctl' },
      h('button', { class: 'nav-btn nav-btn--icon docview__btn', type: 'button', 'aria-label': 'Alejar', onClick: () => setZoom(zoom / 1.25) }, '−'),
      zoomLabel,
      h('button', { class: 'nav-btn nav-btn--icon docview__btn', type: 'button', 'aria-label': 'Acercar', onClick: () => setZoom(zoom * 1.25) }, '+')
    ),
  });
  v.body.classList.add('docview__body--pdf');
  const pagesEl = h('div', { class: 'pdfpages' });
  const status = h('div', { class: 'docview__status' }, 'Abriendo PDF…');
  v.body.append(status, pagesEl);

  let doc;
  try {
    const pdfjs = await loadPdfJs();
    const data = new Uint8Array(await blob.arrayBuffer());
    doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  } catch (e) {
    console.error(e);
    status.textContent = 'No se pudo abrir el PDF aquí.';
    status.append(h('button', { class: 'btn btn--small', type: 'button', onClick: () => shareBlob(blob, nombre, 'application/pdf') }, 'Abrir en otra app'));
    return;
  }
  status.textContent = pagina ? 'Página ' + pagina + ' de ' + doc.numPages : doc.numPages + (doc.numPages === 1 ? ' página' : ' páginas');

  const pages = [];
  const renderPage = async (p) => {
    if (p.rendering) return;
    p.rendering = true;
    const page = await doc.getPage(p.n);
    const base = page.getViewport({ scale: 1 });
    const cssW = Math.min(v.body.clientWidth - 24, 900) * zoom;
    const scale = cssW / base.width;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const vp = page.getViewport({ scale: scale * dpr });
    const canvas = h('canvas', { class: 'pdfpage__canvas' });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    canvas.style.width = Math.floor(vp.width / dpr) + 'px';
    canvas.style.height = Math.floor(vp.height / dpr) + 'px';
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    p.el.replaceChildren(canvas, h('span', { class: 'pdfpage__num' }, p.n + ' / ' + doc.numPages));
    p.el.style.minHeight = '';
    p.done = true;
    p.rendering = false;
  };
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && renderPage(e.target._p)), { root: v.body, rootMargin: '600px 0px' })
    : null;
  const layout = async () => {
    pagesEl.replaceChildren();
    pages.length = 0;
    const first = await doc.getPage(1);
    const vp1 = first.getViewport({ scale: 1 });
    const cssW = Math.min(v.body.clientWidth - 24, 900) * zoom;
    for (let n = 1; n <= doc.numPages; n++) {
      if (pagina && n !== pagina) continue;
      const el = h('div', { class: 'pdfpage' });
      el.style.minHeight = Math.round((cssW / vp1.width) * vp1.height) + 'px';
      el.style.width = Math.round(cssW) + 'px';
      const p = { n, el };
      el._p = p;
      pages.push(p);
      pagesEl.append(el);
      if (io) io.observe(el);
      else renderPage(p);
    }
  };
  const setZoom = (z) => {
    zoom = Math.max(0.5, Math.min(4, z));
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    layout();
  };
  await layout();
}

// ---------------- .pkpass ----------------
let fflatePromise = null;
let bwipPromise = null;
const loadFflate = () => (fflatePromise = fflatePromise || import(VENDOR + 'fflate.min.mjs'));
const loadBwip = () => (bwipPromise = bwipPromise || import(VENDOR + 'bwip.min.mjs'));

function decodeText(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
  return new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
}

function parseStrings(text) {
  const map = {};
  const re = /"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;/g;
  let m;
  while ((m = re.exec(text))) map[m[1].replace(/\\"/g, '"')] = m[2].replace(/\\n/g, '\n').replace(/\\"/g, '"');
  return map;
}

function cssColor(c, fallback) {
  if (!c) return fallback;
  const m = String(c).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return `rgb(${m[1]}, ${m[2]}, ${m[3]})`;
  if (/^#[0-9a-f]{3,8}$/i.test(c)) return c;
  return fallback;
}

export async function parsePkpass(blob) {
  const { unzipSync } = await loadFflate();
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const names = Object.keys(files);
  const find = (re) => names.find((n) => re.test(n));
  const passName = find(/(^|\/)pass\.json$/i);
  if (!passName) throw new Error('El archivo no contiene pass.json');
  const txt = decodeText(files[passName]).replace(/,\s*([}\]])/g, '$1');
  const pass = JSON.parse(txt);
  const lang = (navigator.language || 'es').slice(0, 2);
  const strName = find(new RegExp('(^|/)' + lang + '\\.lproj/pass\\.strings$', 'i')) || find(/(^|\/)es\.lproj\/pass\.strings$/i) || find(/(^|\/)en\.lproj\/pass\.strings$/i);
  const strings = strName ? parseStrings(decodeText(files[strName])) : {};
  const img = (base) => {
    const n = find(new RegExp('(^|/)(' + lang + '\\.lproj/)?' + base + '@3x\\.png$', 'i')) || find(new RegExp('(^|/)(' + lang + '\\.lproj/)?' + base + '@2x\\.png$', 'i')) || find(new RegExp('(^|/)' + base + '\\.png$', 'i'));
    return n ? new Blob([files[n]], { type: 'image/png' }) : null;
  };
  return { pass, strings, images: { logo: img('logo'), strip: img('strip'), thumbnail: img('thumbnail'), icon: img('icon'), background: img('background'), footer: img('footer') } };
}

const STYLES = ['boardingPass', 'eventTicket', 'coupon', 'storeCard', 'generic'];
const FORMAT = {
  PKBarcodeFormatQR: 'qrcode',
  PKBarcodeFormatPDF417: 'pdf417',
  PKBarcodeFormatAztec: 'azteccode',
  PKBarcodeFormatCode128: 'code128',
};

function fmtValue(f, t) {
  let v = f.value;
  if (v == null) return '';
  if (f.dateStyle || f.timeStyle) {
    // Mostrar la hora local del propio pase (la del aeropuerto), no la del móvil
    const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (m && !f.ignoresTimeZone) {
      const showDate = f.dateStyle && f.dateStyle !== 'PKDateStyleNone';
      const showTime = f.timeStyle && f.timeStyle !== 'PKDateStyleNone';
      const local = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      const parts = [];
      if (showDate) parts.push(local.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: f.dateStyle === 'PKDateStyleShort' ? undefined : 'numeric' }));
      if (showTime) parts.push(m[4] + ':' + m[5]);
      if (parts.length) return parts.join(' · ');
    }
    const d = new Date(v);
    if (!isNaN(d)) {
      const map = { PKDateStyleShort: 'short', PKDateStyleMedium: 'medium', PKDateStyleLong: 'long', PKDateStyleFull: 'full' };
      const o = {};
      if (f.dateStyle && f.dateStyle !== 'PKDateStyleNone') o.dateStyle = map[f.dateStyle] || 'medium';
      if (f.timeStyle && f.timeStyle !== 'PKDateStyleNone') o.timeStyle = map[f.timeStyle] === 'full' ? 'long' : map[f.timeStyle] || 'short';
      if (f.ignoresTimeZone) o.timeZone = 'UTC';
      try {
        return d.toLocaleString('es-ES', o);
      } catch (_) {
        return d.toLocaleString('es-ES');
      }
    }
  }
  if (f.currencyCode && typeof v === 'number') return new Intl.NumberFormat('es-ES', { style: 'currency', currency: f.currencyCode }).format(v);
  return t(String(v));
}

export async function openPkpass(blob, { nombre = 'Pase', onWallet } = {}) {
  const v = shell(nombre, { onShare: () => shareBlob(blob, /\.pkpass$/i.test(nombre) ? nombre : nombre + '.pkpass', 'application/vnd.apple.pkpass') });
  v.body.classList.add('docview__body--pass');
  v.body.append(h('div', { class: 'docview__status' }, 'Leyendo el pase…'));
  let data;
  try {
    data = await parsePkpass(blob);
  } catch (e) {
    console.error(e);
    v.body.replaceChildren(h('div', { class: 'docview__status' }, 'No se pudo leer el pase: ' + e.message));
    return;
  }
  const { pass, strings, images } = data;
  const t = (s) => (s != null && strings[s] != null ? strings[s] : s);
  const style = STYLES.find((s) => pass[s]) || 'generic';
  const S = pass[style] || {};
  const bg = cssColor(pass.backgroundColor, '#1f2a44');
  const fg = cssColor(pass.foregroundColor, '#ffffff');
  const lb = cssColor(pass.labelColor, fg);
  const url = (b) => (b ? v.track(URL.createObjectURL(b)) : null);

  const field = (f, cls = '') =>
    h(
      'div',
      { class: 'pk__f ' + cls + (f.textAlignment === 'PKTextAlignmentRight' ? ' pk__f--r' : '') },
      f.label ? h('span', { class: 'pk__lbl', style: { color: lb } }, t(f.label)) : null,
      h('span', { class: 'pk__val' }, fmtValue(f, t))
    );
  const fields = (arr, cls) => (arr && arr.length ? h('div', { class: 'pk__row ' + (cls || '') }, ...arr.map((f) => field(f))) : null);

  const transit = {
    PKTransitTypeAir: 'avion',
    PKTransitTypeTrain: 'tren',
    PKTransitTypeBus: 'navegar',
    PKTransitTypeBoat: 'ola',
    PKTransitTypeGeneric: 'flecha',
  }[S.transitType];

  const primary =
    style === 'boardingPass' && S.primaryFields && S.primaryFields.length >= 2
      ? h('div', { class: 'pk__route' }, field(S.primaryFields[0], 'pk__f--big'), h('span', { class: 'pk__transit', style: { color: lb } }, icon(transit || 'flecha', { size: 28, strokeWidth: 2 })), field(S.primaryFields[1], 'pk__f--big pk__f--r'))
      : fields(S.primaryFields, 'pk__row--primary');

  const barcodes = (pass.barcodes && pass.barcodes.length ? pass.barcodes : pass.barcode ? [pass.barcode] : []).filter((b) => b && b.message);
  const bc = barcodes.find((b) => FORMAT[b.format]) || null;
  const codeBox = h('div', { class: 'pk__code' + (bc && bc.format === 'PKBarcodeFormatQR' ? ' pk__code--square' : '') });
  if (bc) {
    loadBwip()
      .then((bw) => {
        const bcid = FORMAT[bc.format];
        const opts = { bcid, text: bc.message, scale: 3, includetext: false };
        if (bcid === 'pdf417') {
          opts.columns = 0;
          opts.eclevel = 4;
        }
        const svg = bw[bcid](opts, bw.drawingSVG());
        codeBox.innerHTML = svg;
        if (bc.altText) codeBox.append(h('span', { class: 'pk__alt' }, t(bc.altText)));
      })
      .catch((e) => {
        console.error(e);
        codeBox.append(h('span', { class: 'pk__alt' }, 'Código: ' + bc.message));
      });
  } else if (barcodes.length) {
    codeBox.append(h('span', { class: 'pk__alt' }, barcodes[0].altText || barcodes[0].message));
  }

  const card = h(
    'div',
    { class: 'pk pk--' + style, style: { background: bg, color: fg } },
    images.background && style === 'eventTicket' ? h('img', { class: 'pk__bgimg', src: url(images.background), alt: '' }) : null,
    h(
      'div',
      { class: 'pk__head' },
      images.logo ? h('img', { class: 'pk__logo', src: url(images.logo), alt: '' }) : null,
      pass.logoText ? h('span', { class: 'pk__logotext' }, t(pass.logoText)) : null,
      h('div', { class: 'pk__hf' }, ...(S.headerFields || []).map((f) => field(f, 'pk__f--r')))
    ),
    images.strip ? h('div', { class: 'pk__strip' }, h('img', { src: url(images.strip), alt: '' }), primary) : primary,
    images.thumbnail && style !== 'boardingPass' ? h('img', { class: 'pk__thumb', src: url(images.thumbnail), alt: '' }) : null,
    fields(S.secondaryFields),
    fields(S.auxiliaryFields),
    images.footer ? h('img', { class: 'pk__footer', src: url(images.footer), alt: '' }) : null,
    bc || barcodes.length ? codeBox : null
  );

  const back = (S.backFields || []).length
    ? h(
        'details',
        { class: 'pk__back' },
        h('summary', {}, 'Más información del pase'),
        ...(S.backFields || []).map((f) => h('div', { class: 'pk__backf' }, f.label ? h('b', {}, t(f.label)) : null, h('p', {}, fmtValue(f, t))))
      )
    : null;

  const actions = h(
    'div',
    { class: 'pk__actions' },
    isIOS() && onWallet
      ? h('button', { class: 'btn btn--dark btn--block', type: 'button', onClick: onWallet }, icon('importar', { size: 18, strokeWidth: 2 }), 'Añadir a Apple Wallet')
      : null,
    h('p', { class: 'muted small' }, 'Sube el brillo de la pantalla al enseñar el código. Este pase se ve sin conexión.')
  );

  v.body.replaceChildren(card, actions, back);
  if (pass.organizationName || pass.description) {
    const ttl = v.overlay.querySelector('.docview__title');
    if (ttl) ttl.textContent = t(pass.description) || t(pass.organizationName) || nombre;
  }
  return pass;
}

// Abre cualquier archivo según su tipo
export function openFile(blob, { tipo, nombre, onWallet, pagina } = {}) {
  const t = tipo || (blob.type === 'application/pdf' ? 'pdf' : /^image\//.test(blob.type) ? 'imagen' : 'otro');
  if (t === 'pkpass') return openPkpass(blob, { nombre, onWallet });
  if (t === 'pdf') return openPdf(blob, { nombre, pagina });
  if (t === 'imagen') return openImage(blob, { nombre });
  toast('Este tipo de archivo se abre con otra app', 'info');
  return shareBlob(blob, nombre || 'archivo', blob.type);
}
