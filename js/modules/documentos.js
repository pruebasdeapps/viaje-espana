import { h, openForm, confirmDialog, fmtDate, fmtMoney, toast, attachContextMenu } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { get as getSetting } from '../settings.js';
import { section, row, list, empty, badge, chips } from './common.js';
import { mapUrl, openExternal } from '../platform.js';
import { uploadFile, signedUrl, downloadFile, removeFile as removeStorageFile } from '../storage.js';
import { putFile, getFile, deleteFile as deleteCachedFile, listFileKeys } from '../db.js';
import { openFile } from '../docviewer.js';
import { currentPerson, actionSheet, icon } from '../ui.js';
import { SYNC_ENABLED } from '../config.js';
import { currentUser } from '../sync.js';
import { isAdmin } from '../profiles.js';
import * as hospedajes from './hospedajes.js';
import * as seguro from './seguro.js';
import { NOMBRES_AEROLINEA, aerolineaDe, checkinUrl, checkinTexto, pasajerosDe, esDe } from '../aerolineas.js';

export const meta = { key: 'documentos', label: 'Reservas', icon: 'documentos' };

const TIPOS = ['Entrada', 'Documento', 'Vuelo', 'Hotel', 'Tren', 'Seguro', 'Pasaporte', 'Alquiler auto', 'Otro'];
const TYPE_STYLE = {
  Entrada: ['documentos', 'coral'],
  Documento: ['clip', 'teal'],
  Vuelo: ['avion', 'sea'],
  Hotel: ['casa', 'plum'],
  Tren: ['tren', 'teal'],
  Seguro: ['candado', 'olive'],
  Pasaporte: ['persona', 'red'],
  'Alquiler auto': ['navegar', 'sun'],
  Otro: ['info', 'gray'],
};
const FILE_LABEL = { pdf: 'PDF', pkpass: 'Pass', imagen: 'Imagen', otro: 'Archivo' };

let tipoFilter = '';
let vistaMios = null; // null = según el perfil (miembros ven primero lo suyo)
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export function archivoLabel(tipo) {
  return FILE_LABEL[tipo] || 'Archivo';
}

function styleFor(t) {
  const [iconName, iconColor] = TYPE_STYLE[t] || TYPE_STYLE.Otro;
  return { iconName, iconColor };
}

function fileTypeOf(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pkpass') return 'pkpass';
  if (ext === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic'].includes(ext)) return 'imagen';
  return 'otro';
}

function prettyName(name) {
  return String(name).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Documento';
}

function personFromFilename(name) {
  const n = String(name).toLowerCase();
  for (const p of getSetting('people') || []) if (n.includes(p.toLowerCase())) return p;
  return '';
}

function FIELDS() {
  return [
    { name: 'titulo', label: 'Título', required: true, section: 'Documento' },
    { name: 'tipo', label: 'Tipo', type: 'select', options: TIPOS, section: 'Documento' },
    { name: 'asignado', label: 'Asignado a (o «Todos»)', type: 'combobox', options: [...(getSetting('people') || []), 'Todos'], section: 'Documento' },
    { name: 'numero', label: 'N.º de reserva', section: 'Documento' },
    { name: 'fecha', label: 'Fecha', type: 'date', section: 'Cuándo' },
    { name: 'hora', label: 'Hora', type: 'time', section: 'Cuándo' },
    { name: 'hora_llegada', label: 'Hora de llegada (vuelos y trenes)', type: 'time', section: 'Cuándo' },
    { name: 'ubicacion', label: 'Ubicación', section: 'Dónde' },
    { name: 'aerolinea', label: 'Aerolínea', type: 'select', options: NOMBRES_AEROLINEA, section: 'Vuelo' },
    { name: 'vuelo', label: 'N.º de vuelo', placeholder: 'VY8061', section: 'Vuelo' },
    { name: 'pasajeros', label: 'Pasajeros', placeholder: 'Claudia, Roberto', section: 'Vuelo' },
    { name: 'url_checkin', label: 'Enlace de check-in (si no es el de la aerolínea)', type: 'url', section: 'Vuelo' },
    { name: 'precio', label: 'Precio (EUR)', type: 'number', section: 'Detalles' },
    { name: 'url', label: 'Enlace', type: 'url', section: 'Detalles' },
    { name: 'nota', label: 'Notas', type: 'textarea', section: 'Detalles' },
    { name: 'id', type: 'hidden' },
  ];
}

export function create() {
  openForm({
    title: 'Nueva reserva',
    values: { tipo: tipoFilter || '' },
    fields: FIELDS(),
    onSubmit: async (data) => {
      const saved = await save('documentos', data);
      toast('Reserva guardada', 'success');
      if (canUpload()) {
        setTimeout(
          () =>
            actionSheet({
              title: '¿Quieres adjuntar el archivo (PDF, foto o pase .pkpass)?',
              items: [{ icon: 'clip', label: 'Adjuntar ahora', onClick: () => attachFile(saved) }],
            }),
          320
        );
      }
    },
  });
}

function canUpload() {
  return SYNC_ENABLED && !!currentUser();
}

function edit(item) {
  openForm({
    title: 'Editar reserva',
    values: item,
    fields: FIELDS(),
    onSubmit: async (data) => {
      await save('documentos', { ...item, ...data });
      toast('Reserva guardada', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(d) {
  if (await confirmDialog('¿Eliminar «' + d.titulo + '»?', { title: 'Eliminar reserva' })) {
    if (d.archivo) {
      await removeStorageFile('entradas', d.archivo).catch(() => {});
      await deleteCachedFile(d.archivo).catch(() => {});
    }
    await remove(d.id);
    toast('Eliminada', 'success');
    return true;
  }
  return false;
}

// Archivos guardados en este dispositivo (para usar sin conexión)
const offline = new Set();
let offlineLoaded = false;
async function loadOffline() {
  try {
    (await listFileKeys()).forEach((k) => offline.add(k));
  } catch (_) {
    /* noop */
  }
  offlineLoaded = true;
}
loadOffline();

export async function getArchivoBlob(d) {
  return getBlob(d);
}

async function getBlob(d) {
  const cached = await getFile(d.archivo).catch(() => null);
  if (cached && cached.blob) return cached.blob;
  if (!navigator.onLine) throw new Error('Sin conexión y este archivo aún no está guardado en el móvil');
  const blob = await downloadFile('entradas', d.archivo);
  await putFile({ path: d.archivo, blob, type: d.archivo_tipo, nombre: d.archivo_nombre });
  offline.add(d.archivo);
  return blob;
}

export async function openArchivo(d) {
  try {
    toast('Abriendo…');
    const blob = await getBlob(d);
    await openFile(blob, {
      tipo: d.archivo_tipo,
      nombre: d.archivo_nombre || d.titulo,
      onWallet: async () => {
        try {
          const url = await signedUrl('entradas', d.archivo);
          if (url) openExternal(url);
        } catch (e) {
          toast(navigator.onLine ? e.message : 'Para añadirlo a Wallet necesitas conexión', 'error');
        }
      },
    });
  } catch (e) {
    toast(e.message, 'error');
  }
}

// Descarga al móvil los archivos indicados (para el aeropuerto sin datos)
export async function saveOffline(docs, { quiet = false } = {}) {
  const pending = docs.filter((d) => d.archivo && !offline.has(d.archivo));
  if (!pending.length) {
    if (!quiet) toast('Todo está ya guardado en este móvil', 'success');
    return 0;
  }
  if (!navigator.onLine) {
    if (!quiet) toast('Necesitas conexión para descargarlos', 'error');
    return 0;
  }
  if (!quiet) toast('Descargando ' + pending.length + ' archivos…');
  let ok = 0;
  for (const d of pending) {
    try {
      const blob = await downloadFile('entradas', d.archivo);
      await putFile({ path: d.archivo, blob, type: d.archivo_tipo, nombre: d.archivo_nombre });
      offline.add(d.archivo);
      ok++;
    } catch (e) {
      console.warn('offline', d.archivo, e);
    }
  }
  if (!quiet) toast(ok + ' de ' + pending.length + ' guardados para usar sin conexión', ok ? 'success' : 'error');
  refresh();
  return ok;
}

// Tras sincronizar: guarda en segundo plano los documentos de la persona actual
let autoRunning = false;
export async function autoSaveMine() {
  if (autoRunning || !canUpload() || !navigator.onLine) return;
  if (getSetting('syncWifiOnly')) {
    const c = navigator.connection;
    if (c && c.type && c.type !== 'wifi' && c.type !== 'ethernet') return;
  }
  autoRunning = true;
  try {
    if (!offlineLoaded) await loadOffline();
    const person = currentPerson();
    const mine = storeList('documentos').filter((d) => d.archivo && (!d.asignado || esDe(d, person)));
    await saveOffline(mine, { quiet: true });
  } finally {
    autoRunning = false;
  }
}

function pickFile(accept, onFile) {
  const input = h('input', { type: 'file', accept, style: { display: 'none' } });
  document.body.append(input);
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (file) onFile(file);
    setTimeout(() => input.remove(), 1000);
  });
  input.click();
}

function attachFile(d) {
  if (!canUpload()) {
    toast('Inicia sesión para subir archivos', 'error');
    return;
  }
  pickFile('.pdf,.pkpass,image/*', async (file) => {
    toast('Subiendo archivo…');
    try {
      const tipo = fileTypeOf(file.name);
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = (d.id || 'doc') + '-' + Date.now() + '-' + safe;
      const ct = tipo === 'pkpass' ? 'application/vnd.apple.pkpass' : file.type || undefined;
      await uploadFile('entradas', path, file, ct);
      await putFile({ path, blob: file, type: tipo, nombre: file.name }).catch(() => {});
      offline.add(path);
      await save('documentos', { ...d, archivo: path, archivo_nombre: file.name, archivo_tipo: tipo });
      toast('Archivo adjuntado', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });
}

async function removeArchivo(d) {
  if (!(await confirmDialog('¿Quitar el archivo adjunto?', { title: 'Quitar archivo', okText: 'Quitar' }))) return;
  try {
    await removeStorageFile('entradas', d.archivo).catch(() => {});
    await deleteCachedFile(d.archivo).catch(() => {});
    await save('documentos', { ...d, archivo: null, archivo_nombre: null, archivo_tipo: null });
    toast('Archivo quitado', 'success');
  } catch (e) {
    toast(e.message, 'error');
  }
}

function boardingPass(d) {
  if (d.archivo) return openArchivo(d);
  toast('Adjunta el boarding pass (PDF o .pkpass) o una foto', 'info');
}

// Archivo recibido desde otra app: se sube como documento asignado a quien lo recibe
// (así aparece en su Cartera) y se abre el formulario para poner nombre y fecha.
export async function subirCompartido(file, tipoUi) {
  if (!canUpload()) {
    toast('Inicia sesión para subir archivos', 'error');
    return null;
  }
  const tipo = fileTypeOf(file.name || '');
  const safe = (file.name || 'archivo').replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = 'share-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) + '-' + safe;
  const ct = tipo === 'pkpass' ? 'application/vnd.apple.pkpass' : file.type || undefined;
  await uploadFile('entradas', path, file, ct);
  const d = await save('documentos', {
    titulo: prettyName(file.name || 'Documento'),
    tipo: tipoUi,
    asignado: getSetting('currentPerson') || '',
    archivo: path,
    archivo_nombre: file.name,
    archivo_tipo: tipo,
  });
  await putFile({ path, blob: file, type: tipo, nombre: file.name }).catch(() => {});
  offline.add(path);
  edit(d);
  return d;
}

const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Busca la reserva (sin archivo) a la que corresponde un archivo, por persona y por las palabras del
// título: «Louvre - Claudia.pdf» → reserva «Louvre» de Claudia; «Vuelo Paris Barcelona…» → «París → Barcelona».
export function reservaParaArchivo(nombre) {
  const n = norm(nombre);
  const persona = personFromFilename(nombre);
  let mejor = null;
  let puntos = 0;
  for (const d of storeList('documentos')) {
    if (d.archivo) continue;
    if (persona ? d.asignado && d.asignado !== persona && d.asignado !== 'Todos' : d.asignado && d.asignado !== 'Todos') continue;
    const palabras = norm(d.titulo).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    if (!palabras.length) continue;
    const hit = palabras.filter((w) => n.includes(w)).length;
    if (!hit || hit < Math.min(palabras.length, 2)) continue;
    const sc = hit * 10 + (persona && d.asignado === persona ? 5 : 0);
    if (sc > puntos) {
      puntos = sc;
      mejor = d;
    }
  }
  return mejor;
}

export function bulkUpload() {
  if (!canUpload()) {
    toast('Inicia sesión para subir archivos', 'error');
    return;
  }
  const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.pkpass,image/*', style: { display: 'none' } });
  document.body.append(input);
  input.addEventListener('change', async () => {
    const files = [...(input.files || [])];
    if (!files.length) {
      input.remove();
      return;
    }
    toast('Subiendo ' + files.length + ' archivos…');
    let ok = 0;
    let adjuntados = 0;
    for (const file of files) {
      try {
        const tipo = fileTypeOf(file.name);
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = 'bulk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) + '-' + safe;
        const ct = tipo === 'pkpass' ? 'application/vnd.apple.pkpass' : file.type || undefined;
        await uploadFile('entradas', path, file, ct);
        const destino = reservaParaArchivo(file.name);
        if (destino) {
          // Ya existe la reserva (p. ej. «Louvre» de Claudia): se le adjunta el archivo
          await save('documentos', { ...destino, asignado: destino.asignado || personFromFilename(file.name), archivo: path, archivo_nombre: file.name, archivo_tipo: tipo });
          await putFile({ path, blob: file, type: tipo, nombre: file.name }).catch(() => {});
          adjuntados++;
        } else {
          await save('documentos', {
            titulo: prettyName(file.name),
            tipo: tipo === 'pkpass' ? 'Entrada' : 'Documento',
            asignado: personFromFilename(file.name),
            archivo: path,
            archivo_nombre: file.name,
            archivo_tipo: tipo,
          });
        }
        ok++;
      } catch (e) {
        console.error('bulk', e);
      }
    }
    toast('Subidos ' + ok + ' de ' + files.length + (adjuntados ? ' · ' + adjuntados + ' en su reserva' : ''), ok ? 'success' : 'error');
    input.remove();
    refresh();
  });
  input.click();
}

export function primaryAction() {
  if (grupo === 'hoteles') return hospedajes.primaryAction();
  if (grupo === 'seguro') return seguro.primaryAction();
  return { icon: 'plus', label: 'Añadir reserva', onClick: create };
}

let grupo = 'reservas';

export function title() {
  return 'Reservas';
}

export function subtitle() {
  return 'Billetes, hoteles y seguro';
}

function grupoSeg() {
  const items = [['reservas', 'Reservas'], ['hoteles', 'Hoteles'], ['seguro', 'Seguro']];
  return h(
    'div',
    { class: 'segmented plan-seg' },
    ...items.map(([k, l]) =>
      h('button', { class: k === grupo ? 'active' : '', type: 'button', onClick: () => { grupo = k; refresh(); } }, l)
    )
  );
}

export function render() {
  const frag = h('div', {});
  frag.append(grupoSeg());
  if (grupo === 'hoteles') frag.append(hospedajes.render());
  else if (grupo === 'seguro') {
    frag.append(seguro.render());
    const pol = storeList('documentos').filter((d) => d.tipo === 'Seguro');
    if (pol.length) {
      frag.append(
        section('Póliza adjunta', list(...pol.map((d) => row({ iconName: 'candado', iconColor: 'olive', title: d.titulo, sub: d.numero ? 'Ref ' + d.numero : null, accessory: d.archivo ? badge((offline.has(d.archivo) ? '✓ ' : '') + archivoLabel(d.archivo_tipo), offline.has(d.archivo) ? 'green' : 'sea') : null, chevron: true, onClick: () => (d.archivo ? openArchivo(d) : edit(d)) }))))
      );
    }
    frag.append(h('button', { class: 'btn btn--block', type: 'button', style: { marginTop: '12px' }, onClick: () => { tipoFilter = 'Seguro'; create(); tipoFilter = ''; } }, icon('clip', { size: 18, strokeWidth: 2 }), 'Adjuntar PDF de la póliza'));
  } else frag.append(renderReservas());
  return frag;
}

export function openEntradas() {
  grupo = 'reservas';
  tipoFilter = 'Entrada';
  vistaMios = false;
  if ((location.hash || '').startsWith('#/documentos')) refresh();
  else location.hash = '#/documentos';
}

function renderReservas() {
  const all = storeList('documentos');
  const person = currentPerson();
  if (vistaMios === null) vistaMios = !!person && !isAdmin() && all.some((d) => esDe(d, person));
  const fragment = h('div', {});

  const seg = h('div', { class: 'segmented segmented--inline' });
  if (person) {
    seg.append(
      h('button', { class: vistaMios ? 'active' : '', type: 'button', onClick: () => { vistaMios = true; refresh(); } }, 'Míos'),
      h('button', { class: !vistaMios ? 'active' : '', type: 'button', onClick: () => { vistaMios = false; refresh(); } }, 'Todos')
    );
  } else {
    seg.append(h('button', { class: 'active', type: 'button' }, 'Todos'));
  }
  fragment.append(
    h(
      'div',
      { class: 'toolbar' },
      seg,
      h(
        'div',
        { class: 'row-actions' },
        !all.some((d) => d.archivo)
          ? null
          : all.some((d) => d.archivo && !offline.has(d.archivo))
          ? h('button', { class: 'btn btn--small', type: 'button', title: 'Guarda los archivos en este móvil para verlos sin conexión', onClick: () => saveOffline(vistaMios && person ? all.filter((d) => esDe(d, person)) : all) }, icon('importar', { size: 16, strokeWidth: 2 }), 'Sin conexión')
          : h('span', { class: 'badge badge--green' }, '✓ Todo sin conexión'),
        isAdmin() ? h('button', { class: 'btn btn--small', type: 'button', title: 'Asigna cada archivo a una persona según su nombre', onClick: bulkUpload }, icon('clip', { size: 16, strokeWidth: 2 }), 'Subir varios') : null
      )
    )
  );
  const tipoCounts = new Map();
  for (const d of all) tipoCounts.set(d.tipo || 'Otro', (tipoCounts.get(d.tipo || 'Otro') || 0) + 1);
  if (tipoFilter && !tipoCounts.has(tipoFilter)) {
    if (tipoFilter !== 'Entrada') tipoFilter = '';
  }
  if (false && (tipoCounts.size > 1 || tipoFilter)) {
    fragment.append(
      chips(
        [{ value: '', label: 'Todo', count: all.length }, ...TIPOS.filter((t) => tipoCounts.has(t) || t === tipoFilter).map((t) => ({ value: t, label: t, count: tipoCounts.get(t) || 0 }))],
        tipoFilter,
        (v) => {
          tipoFilter = v;
          refresh();
        },
        { className: 'chips--scroll' }
      )
    );
  }

  if (!all.length) {
    fragment.append(empty('documentos', 'Guarda aquí vuelos, hoteles y entradas.', 'Añadir reserva', create));
    return fragment;
  }

  let items = all;
  if (tipoFilter) items = items.filter((d) => (d.tipo || 'Otro') === tipoFilter);
  if (vistaMios && person) items = items.filter((d) => esDe(d, person));

  if (!items.length) {
    fragment.append(empty('buscar', vistaMios ? 'No tienes documentos asignados.' : 'No hay documentos de ese tipo.'));
    return fragment;
  }

  const groups = new Map();
  for (const d of items) {
    const key = d.tipo || 'Otro';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }

  const order = TIPOS.filter((t) => groups.has(t));
  for (const tipo of order) {
    const rows = groups.get(tipo).map((d) => {
      const st = styleFor(d.tipo);
      const accessories = [];
      if (d.archivo) accessories.push(badge((offline.has(d.archivo) ? '✓ ' : '') + archivoLabel(d.archivo_tipo), offline.has(d.archivo) ? 'green' : 'sea'));
      if (d.asignado) accessories.push(badge(d.asignado, 'soft'));
      const r = row({
        iconName: st.iconName,
        iconColor: st.iconColor,
        title: d.titulo,
        sub: [d.vuelo, d.numero ? 'Ref ' + d.numero : '', fmtDate(d.fecha), d.hora && d.hora_llegada ? d.hora + ' → ' + d.hora_llegada : d.hora, d.precio ? fmtMoney(d.precio) : ''].filter(Boolean).join(' · ') || null,
        note: d.tipo === 'Vuelo' ? [aerolineaDe(d), pasajerosDe(d).length ? 'Pasajeros: ' + pasajerosDe(d).join(', ') : '', checkinUrl(d) ? checkinTexto(d) : ''].filter(Boolean).join(' · ') || d.ubicacion || null : d.ubicacion || null,
        accessory: accessories.length ? h('span', { class: 'row__accessory' }, ...accessories) : null,
        chevron: true,
        wrap: true,
        onClick: () => (d.archivo ? openArchivo(d) : edit(d)),
      });
      attachContextMenu(r, () => {
        const items2 = [];
        if (d.archivo) items2.push({ icon: 'documentos', label: 'Abrir archivo (' + archivoLabel(d.archivo_tipo) + ')', onClick: () => openArchivo(d) });
        if (d.tipo === 'Vuelo' && checkinUrl(d)) items2.push({ icon: 'avion', label: 'Hacer el check-in (' + (aerolineaDe(d) || 'aerolínea') + ')', onClick: () => openExternal(checkinUrl(d)) });
        if (d.tipo === 'Vuelo') items2.push({ icon: 'avion', label: 'Boarding pass', onClick: () => boardingPass(d) });
        items2.push({ icon: 'clip', label: d.archivo ? 'Cambiar archivo' : 'Adjuntar archivo', onClick: () => attachFile(d) });
        if (d.archivo) items2.push({ icon: 'tache', label: 'Quitar archivo', danger: true, onClick: () => removeArchivo(d) });
        if (d.url) items2.push({ icon: 'enlaces', label: 'Abrir enlace', onClick: () => openExternal(d.url) });
        if (d.ubicacion) items2.push({ icon: 'mapa', label: 'Ver en el mapa', onClick: () => openExternal(mapUrl({ nombre: d.ubicacion, direccion: d.ubicacion })) });
        items2.push({ icon: 'lapiz', label: 'Editar', onClick: () => edit(d) });
        items2.push({ icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(d) });
        return items2;
      });
      if (d.tipo === 'Vuelo' && checkinUrl(d)) {
        const box = h('div', { class: 'vuelo-box' }, r, h('button', { class: 'btn btn--block vuelo-box__checkin', type: 'button', onClick: () => openExternal(checkinUrl(d)) }, icon('avion', { size: 18, strokeWidth: 2 }), 'Hacer el check-in · ' + (aerolineaDe(d) || '')));
        return box;
      }
      return r;
    });
    fragment.append(section(tipo, list(...rows)));
  }
  return fragment;
}
