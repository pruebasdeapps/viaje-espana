// Archivos recibidos desde otras apps (Compartir → Viaje) o con «Importar archivo».
// Se guardan en el móvil y aquí se decide qué son: entrada, reserva, seguro o recibo.
import { h, icon, toast } from '../ui.js';
import { section, empty } from './common.js';
import { subirCompartido } from './documentos.js';
import { create as nuevoGasto } from './gastos.js';

export const meta = { key: 'compartido', label: 'Archivos recibidos', icon: 'importar' };
const SHARE = 'viaje-share';

export function title() {
  return 'Archivos recibidos';
}
export function subtitle() {
  return '';
}

export async function guardarArchivos(files) {
  const cache = await caches.open(SHARE);
  let n = 0;
  for (const f of files) {
    await cache.put(
      new Request(location.origin + '/__shared/' + Date.now() + '-' + n++),
      new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'archivo') } })
    );
  }
}

export function importarArchivos() {
  const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.pkpass,image/*', style: { display: 'none' } });
  document.body.append(input);
  input.addEventListener('change', async () => {
    const files = [...(input.files || [])];
    input.remove();
    if (!files.length) return;
    try {
      await guardarArchivos(files);
    } catch (e) {
      return toast('No se pudo guardar el archivo en este móvil', 'error');
    }
    if (location.hash === '#/compartido') window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = '#/compartido';
  });
  input.click();
}

async function leer() {
  if (!('caches' in window)) return [];
  const cache = await caches.open(SHARE);
  const reqs = await cache.keys();
  const out = [];
  for (const r of reqs) {
    const res = await cache.match(r);
    if (!res) continue;
    const blob = await res.blob();
    const name = decodeURIComponent(res.headers.get('x-name') || 'archivo');
    out.push({ req: r, file: new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }) });
  }
  return out;
}

const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

export function render() {
  const box = h('div', {});
  const paint = async () => {
    let items = [];
    try {
      items = await leer();
    } catch (_) {
      items = [];
    }
    if (!items.length) {
      box.replaceChildren(empty('importar', 'No hay archivos pendientes. Desde otra app, elige Compartir y Viaje, o usa «Importar archivo» en el botón +.'));
      return;
    }
    const done = async (it) => {
      const cache = await caches.open(SHARE);
      await cache.delete(it.req);
      paint();
    };
    const doc = (it, tipo) => async () => {
      try {
        toast('Subiendo…');
        const d = await subirCompartido(it.file, tipo);
        if (d) await done(it);
      } catch (e) {
        toast(e.message || 'No se pudo subir', 'error');
      }
    };
    const isImg = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|heic)$/i.test(f.name);
    box.replaceChildren(
      ...items.map((it) =>
        section(
          null,
          h(
            'div',
            { class: 'compartido' },
            h('div', { class: 'compartido__name' }, icon('documentos', { size: 20, strokeWidth: 2 }), h('span', {}, h('b', {}, it.file.name), h('small', {}, kb(it.file.size)))),
            h('div', { class: 'compartido__q' }, '¿Qué es?'),
            h(
              'div',
              { class: 'compartido__btns' },
              h('button', { class: 'btn btn--primary btn--small', type: 'button', onClick: doc(it, 'Entrada') }, 'Entrada'),
              h('button', { class: 'btn btn--small', type: 'button', onClick: doc(it, 'Documento') }, 'Reserva'),
              h('button', { class: 'btn btn--small', type: 'button', onClick: doc(it, 'Seguro') }, 'Seguro'),
              isImg(it.file)
                ? h('button', { class: 'btn btn--small', type: 'button', onClick: async () => { nuevoGasto({ _file: it.file, _recibo: true }); await done(it); } }, 'Recibo de gasto')
                : null,
              h('button', { class: 'btn btn--small', type: 'button', onClick: () => done(it) }, 'Descartar')
            ),
            h('p', { class: 'muted small' }, 'Las entradas se asignan a ti y aparecen en tu Cartera.')
          )
        )
      )
    );
  };
  paint();
  return box;
}
