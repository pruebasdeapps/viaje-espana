import { icon } from './icons.js';
import { get as getSetting, set as setSetting } from './settings.js';

export { icon };

// replaceChildren/append convierten null en el texto «null»; aquí se ignoran.
(function patchNullChildren() {
  for (const proto of [Element.prototype, DocumentFragment.prototype]) {
    for (const name of ['replaceChildren', 'append']) {
      const orig = proto[name];
      if (!orig || orig.__safe) continue;
      const safe = function (...nodes) {
        return orig.apply(this, nodes.filter((n) => n !== null && n !== undefined && n !== false));
      };
      safe.__safe = true;
      proto[name] = safe;
    }
  }
})();

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function appendKids(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key === 'on' && typeof value === 'object') {
      for (const [ev, fn] of Object.entries(value)) el.addEventListener(ev, fn);
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in el && key !== 'list') {
      try {
        el[key] = value;
      } catch (_) {
        el.setAttribute(key, value);
      }
    } else {
      el.setAttribute(key, value);
    }
  }
  appendKids(el, kids);
  return el;
}

const viewCleanups = [];
export function onViewCleanup(fn) {
  viewCleanups.push(fn);
}
export function runViewCleanup() {
  while (viewCleanups.length) {
    try {
      viewCleanups.pop()();
    } catch (_) {
      /* noop */
    }
  }
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function fmtMoney(value, currency = 'EUR') {
  const n = Number(value) || 0;
  try {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency }).format(n);
  } catch (_) {
    return n.toFixed(2) + ' ' + currency;
  }
}

export function fmtDate(value) {
  if (!value) return '';
  const d = new Date(value.length <= 10 ? value + 'T00:00:00' : value);
  if (isNaN(d)) return value;
  return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtDateLong(value) {
  const d = value ? new Date(value.length <= 10 ? value + 'T00:00:00' : value) : new Date();
  if (isNaN(d)) return value || '';
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function localISO(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function todayISO() {
  return localISO(new Date());
}

export function addDaysISO(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return localISO(d);
}

export function escapeHTML(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

let toastTimer = null;
export function toast(message, kind = 'info') {
  let box = document.querySelector('.toast');
  if (!box) {
    box = h('div', { class: 'toast' });
    document.body.append(box);
  }
  box.className = 'toast toast--' + kind + ' toast--show';
  const ic = { success: 'check', error: 'info', info: 'info' }[kind] || 'info';
  box.replaceChildren(icon(ic, { size: 18, strokeWidth: 2.2 }), h('span', {}, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.className = 'toast toast--' + kind), 2400);
}

function lockScroll() {
  document.body.classList.add('modal-open');
}
function unlockScroll() {
  if (overlayStack.length === 0) document.body.classList.remove('modal-open');
}

const overlayStack = [];
let suppressPop = false;

export function enterOverlay(el) {
  overlayStack.push(el);
  try {
    history.pushState({ ov: overlayStack.length }, '');
  } catch (_) {
    /* ignore */
  }
}

function removeOverlayEl(el) {
  if (!el) return;
  const done = () => {
    if (document.body.contains(el)) el.remove();
  };
  if (el.classList && el.classList.contains('sheet-overlay') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.classList.add('is-closing');
    setTimeout(done, 300);
  } else {
    done();
  }
  if (typeof el._onClose === 'function') {
    const fn = el._onClose;
    el._onClose = null;
    try {
      fn();
    } catch (_) {
      /* noop */
    }
  }
}

export function exitOverlay(el) {
  const i = overlayStack.indexOf(el);
  if (i === -1) {
    removeOverlayEl(el);
    unlockScroll();
    return;
  }
  const wasTop = i === overlayStack.length - 1;
  overlayStack.splice(i, 1);
  removeOverlayEl(el);
  unlockScroll();
  if (wasTop) {
    suppressPop = true;
    try {
      history.back();
    } catch (_) {
      suppressPop = false;
    }
  }
}

export function overlayOpen() {
  return overlayStack.length > 0;
}

export function closeTopOverlay() {
  const el = overlayStack[overlayStack.length - 1];
  if (el) exitOverlay(el);
}

window.addEventListener('popstate', (e) => {
  if (suppressPop) {
    suppressPop = false;
    return;
  }
  const st = e.state || history.state;
  // «Adelante» hacia una hoja ya cerrada: esa entrada está vacía, así que se salta sin hacer nada.
  if (st && st.ov && overlayStack.length < st.ov) {
    suppressPop = true;
    try { history.back(); } catch (_) { suppressPop = false; }
    return;
  }
  const el = overlayStack.pop();
  removeOverlayEl(el);
  unlockScroll();
});

// Si se cambia de página con una hoja abierta (por ejemplo, desde la barra inferior), se cierran las hojas.
window.addEventListener('hashchange', () => {
  while (overlayStack.length) {
    const el = overlayStack.pop();
    removeOverlayEl(el);
  }
  unlockScroll();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && overlayStack.length) closeTopOverlay();
});

export function closeSheet() {
  closeTopOverlay();
}


// Gesto de móvil: arrastrar la hoja hacia abajo para cerrarla (desde el asa, la cabecera o el contenido arriba del todo).
function attachSwipeDown(sheet, overlay) {
  let startY = 0;
  let dy = 0;
  let dragging = false;
  let armed = false;
  let t0 = 0;
  const body = sheet.querySelector('.sheet__body') || sheet;
  const onStart = (e) => {
    if (e.touches.length !== 1) return;
    const inHandle = e.target.closest && e.target.closest('.sheet__grabber, .sheet__nav, .action-sheet__title');
    const scrollable = e.target.closest && e.target.closest('.sheet__body, .action-sheet__group');
    const atTop = !scrollable || (scrollable.scrollTop || 0) <= 0;
    armed = Boolean(inHandle || atTop);
    if (e.target.closest && e.target.closest('input, textarea, select')) armed = Boolean(inHandle);
    startY = e.touches[0].clientY;
    dy = 0;
    dragging = false;
    t0 = Date.now();
  };
  const onMove = (e) => {
    if (!armed) return;
    dy = e.touches[0].clientY - startY;
    if (!dragging) {
      if (dy > 8) {
        dragging = true;
        sheet.style.transition = 'none';
      } else if (dy < -8) {
        armed = false;
        return;
      }
    }
    if (dragging) {
      e.preventDefault();
      sheet.style.transform = 'translateY(' + Math.max(0, dy) + 'px)';
    }
  };
  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    const fast = dy / Math.max(1, Date.now() - t0) > 0.6;
    sheet.style.transition = 'transform 0.2s ease';
    if (dy > 110 || (fast && dy > 40)) {
      sheet.style.transform = 'translateY(100%)';
      setTimeout(() => exitOverlay(overlay), 120);
    } else {
      sheet.style.transform = '';
    }
  };
  sheet.addEventListener('touchstart', onStart, { passive: true });
  sheet.addEventListener('touchmove', onMove, { passive: false });
  sheet.addEventListener('touchend', onEnd);
  sheet.addEventListener('touchcancel', onEnd);
}

// Hueco realmente visible: descuenta el teclado y las barras del navegador, para que las ventanas nunca queden tapadas por abajo.
function ajustarVisor() {
  const v = window.visualViewport;
  const ov = overlayStack[overlayStack.length - 1];
  if (!v || !ov || !ov.isConnected || v.scale > 1.01) return;
  const arriba = Math.max(0, Math.round(v.offsetTop));
  const abajo = Math.max(0, Math.round(ov.offsetHeight - v.offsetTop - v.height));
  const st = document.documentElement.style;
  st.setProperty('--vv-top', arriba + 'px');
  st.setProperty('--vv-bot', abajo + 'px');
  // Con el teclado abierto, el campo que se está escribiendo queda a la vista.
  const act = document.activeElement;
  if (abajo > 80 && act && ov.contains(act) && /^(INPUT|TEXTAREA)$/.test(act.tagName)) act.scrollIntoView({ block: 'nearest' });
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', ajustarVisor);
  window.visualViewport.addEventListener('scroll', ajustarVisor);
}

function mountOverlay(overlay, { dismissible = true, onClose } = {}) {
  if (dismissible) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) exitOverlay(overlay);
    });
  }
  if (onClose) overlay._onClose = onClose;
  document.body.append(overlay);
  lockScroll();
  enterOverlay(overlay);
  ajustarVisor();
  if (dismissible) {
    const sh = overlay.querySelector('.sheet, .action-sheet');
    if (sh) attachSwipeDown(sh, overlay);
  }
  return overlay;
}

export function actionSheet({ title, items = [], onClose } = {}) {
  const group = h('div', { class: 'action-sheet__group' });
  if (title) group.append(h('div', { class: 'action-sheet__title' }, title));
  for (const item of items) {
    group.append(
      h(
        'button',
        {
          class: 'action-sheet__item' + (item.danger ? ' action-sheet__item--danger' : ''),
          type: 'button',
          onClick: () => {
            overlay._onClose = null;
            exitOverlay(overlay);
            if (item.onClick) setTimeout(() => item.onClick(), 10);
          },
        },
        item.icon ? icon(item.icon, { size: 20, strokeWidth: 1.9 }) : null,
        h('span', {}, item.label)
      )
    );
  }
  const wrap = h(
    'div',
    { class: 'action-sheet', onClick: (e) => e.stopPropagation() },
    group,
    h('button', { class: 'action-sheet__cancel', type: 'button', onClick: () => exitOverlay(overlay) }, 'Cancelar')
  );
  const overlay = h('div', { class: 'sheet-overlay sheet-overlay--bottom' }, wrap);
  return mountOverlay(overlay, { onClose });
}

// Botones de la cabecera de las hojas al estilo iOS 26: círculos de cristal con ✕ (cerrar) y ✓ (guardar).
const TXT_CERRAR = /^(cancelar|cerrar|volver)$/i;
const TXT_OK = /^(guardar|guardar cambios|añadir|hecho|crear|listo|ok|aceptar)$/i;
function botonCirculo(btn) {
  if (!btn || btn.tagName !== 'BUTTON' || btn.dataset.circulo) return btn;
  const txt = (btn.textContent || '').trim();
  const cerrar = TXT_CERRAR.test(txt);
  const ok = TXT_OK.test(txt);
  if (!cerrar && !ok) return btn;
  btn.dataset.circulo = '1';
  btn.setAttribute('aria-label', txt);
  btn.title = txt;
  btn.classList.add('hoja-circ', ok ? 'hoja-circ--ok' : 'hoja-circ--x');
  btn.replaceChildren(icon(ok ? 'check' : 'cerrar', { size: 19, strokeWidth: 2.6 }));
  return btn;
}

export function openSheet({ title, body, leading, trailing, dismissible = true } = {}) {
  // ✕ siempre a la izquierda; si la ventana no trae botones, se le pone uno para cerrar.
  if (!leading && trailing && TXT_CERRAR.test((trailing.textContent || '').trim())) {
    leading = trailing;
    trailing = null;
  }
  if (!leading && dismissible) leading = h('button', { class: 'nav-btn', type: 'button', onClick: () => exitOverlay(sheet._overlay) }, 'Cerrar');
  botonCirculo(leading);
  botonCirculo(trailing);
  const sheet = h(
    'div',
    { class: 'sheet' },
    h('div', { class: 'sheet__grabber' }),
    h(
      'div',
      { class: 'sheet__nav' },
      leading || h('span', {}),
      h('div', { class: 'sheet__title' }, title || ''),
      trailing || h('span', {})
    ),
    h('div', { class: 'sheet__body' }, body)
  );
  const overlay = h('div', { class: 'sheet-overlay' }, sheet);
  mountOverlay(overlay, { dismissible });
  sheet._overlay = overlay;
  return sheet;
}

export function confirmDialog(message, { title, okText = 'Eliminar', danger = true } = {}) {
  return new Promise((resolve) => {
    actionSheet({
      title: message,
      items: [{ label: okText, danger, onClick: () => resolve(true) }],
      onClose: () => resolve(false),
    });
  });
}

export function attachContextMenu(el, getItems, { button = true } = {}) {
  let timer = null;
  const resolveItems = () => (typeof getItems === 'function' ? getItems() : getItems) || [];
  const suppress = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const open = () => {
    const items = resolveItems().filter(Boolean);
    if (items.length) actionSheet({ title: null, items });
  };
  const start = (e) => {
    if (e.target.closest && e.target.closest('button, a, input, label') && e.target.closest('button, a, input, label') !== el) return;
    timer = setTimeout(() => {
      timer = null;
      navigator.vibrate && navigator.vibrate(8);
      el.addEventListener('click', suppress, true);
      setTimeout(() => el.removeEventListener('click', suppress, true), 700);
      open();
    }, 480);
  };
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointermove', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    open();
  });
  if (button) {
    const more = h(
      'button',
      {
        class: 'row__more',
        type: 'button',
        'aria-label': 'Más opciones',
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          open();
        },
      },
      icon('masH', { size: 20, strokeWidth: 2.2 })
    );
    // El botón "Más opciones" va dentro de la fila: el rol de botón pasa a la zona de texto
    // para no anidar un botón dentro de otro.
    const main = el.querySelector(':scope > .row__main');
    if (main && el.getAttribute('role') === 'button') {
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      main.setAttribute('role', 'button');
      main.setAttribute('tabindex', '0');
    }
    const chev = el.querySelector(':scope > .row__chevron');
    if (chev) chev.replaceWith(more);
    else el.append(more);
  }
}

function fieldControl(field, values) {
  const val = values[field.name];
  const common = {
    name: field.name,
    id: 'f_' + field.name,
    required: !!field.required,
    placeholder: field.placeholder || '',
    ...(field.attrs || {}),
  };
  if (field.type === 'textarea') {
    return h('textarea', { ...common, rows: field.rows || 4 }, val || '');
  }
  if (field.type === 'select') {
    return h(
      'select',
      common,
      h('option', { value: '' }, field.placeholder || 'Elegir…'),
      ...(field.options || []).map((opt) => {
        const value = typeof opt === 'string' ? opt : opt.value;
        const label = typeof opt === 'string' ? opt : opt.label;
        return h('option', { value, selected: String(val ?? '') === String(value) }, label);
      })
    );
  }
  if (field.type === 'checkbox') {
    return h('input', { ...common, type: 'checkbox', checked: !!val });
  }
  return h('input', {
    ...common,
    type: field.type || 'text',
    value: val ?? '',
    ...(field.type === 'number' ? { step: field.step || 'any', inputmode: 'decimal' } : {}),
  });
}

function iconoSeccion(nombre = '') {
  const n = nombre.toLowerCase();
  if (/cu[aá]ndo|fecha/.test(n)) return 'calendario';
  if (/d[oó]nde|ubicaci/.test(n)) return 'ubicacion';
  if (/vuelo/.test(n)) return 'avion';
  if (/opini|recomend/.test(n)) return 'estrella';
  if (/emergencia/.test(n)) return 'alerta';
  if (/cobertura/.test(n)) return 'escudo';
  if (/texto|nota/.test(n)) return 'notas';
  if (/qu[eé]/.test(n)) return 'etiqueta';
  return 'info';
}

function buildForm(fields, values) {
  const form = h('form', { class: 'form', novalidate: true });
  let currentSection = null;
  let list = null;

  const addField = (field) => {
    if (field.type === 'hidden') {
      form.append(h('input', { type: 'hidden', name: field.name, value: values[field.name] ?? '' }));
      return;
    }
    if (field.type === 'combobox') {
      const listId = 'dl_' + field.name + '_' + Math.random().toString(36).slice(2, 6);
      const input = h('input', {
        name: field.name,
        id: 'f_' + field.name,
        type: 'text',
        value: values[field.name] ?? '',
        placeholder: field.placeholder || '',
        list: listId,
        ...(field.attrs || {}),
      });
      const options = (field.options || []).map((o) =>
        h('option', { value: typeof o === 'string' ? o : o.value })
      );
      const dl = h('datalist', { id: listId }, ...options);
      list.append(
        h(
          'label',
          { class: 'field', for: input.id },
          h('span', { class: 'field__label' }, field.label, field.required ? h('em', {}, ' *') : null),
          input,
          dl
        )
      );
      if (field.help) list.append(h('div', { class: 'field__help' }, field.help));
      return;
    }
    if (field.type === 'people') {
      const current = Array.isArray(values[field.name]) && values[field.name].length ? values[field.name] : field.options || [];
      const boxes = [];
      const wrap = h('div', { class: 'pchips' });
      for (const p of field.options || []) {
        const cb = h('input', { type: 'checkbox', checked: current.includes(p) });
        boxes.push({ name: p, cb });
        wrap.append(h('label', { class: 'pchip' }, cb, h('span', { class: 'pchip__avatar' }, initials(p)), h('span', {}, p)));
      }
      const toggleAll = h(
        'button',
        {
          class: 'link-btn',
          type: 'button',
          onClick: () => {
            const allOn = boxes.every((b) => b.cb.checked);
            boxes.forEach((b) => (b.cb.checked = !allOn));
          },
        },
        'Todos / ninguno'
      );
      const sec = h(
        'section',
        { class: 'section' },
        h('div', { class: 'section__header section__header--row' }, h('span', {}, field.label), toggleAll),
        h('div', { class: 'list list--pad' }, wrap)
      );
      sec._people = boxes;
      sec._name = field.name;
      form._peopleFields = form._peopleFields || [];
      form._peopleFields.push(sec);
      form.append(sec);
      return;
    }
    const control = fieldControl(field, values);
    let row;
    if (field.type === 'textarea') {
      row = h(
        'label',
        { class: 'field field--stack', for: control.id },
        h('span', { class: 'field__label' }, field.label, field.required ? h('em', {}, ' *') : null),
        control
      );
    } else if (field.type === 'checkbox') {
      row = h(
        'label',
        { class: 'field field--check', for: control.id },
        h('span', { class: 'field__label' }, field.label),
        h('span', { class: 'switch' }, control, h('span', {}))
      );
    } else {
      row = h(
        'label',
        { class: 'field', for: control.id },
        h('span', { class: 'field__label' }, field.label, field.required ? h('em', {}, ' *') : null),
        control
      );
    }
    list.append(row);
    if (field.help) list.append(h('div', { class: 'field__help' }, field.help));
  };

  // Agrupar por sección. La sección con algo obligatorio, o marcada como principal, o la primera, queda abierta en tarjeta;
  // el resto son desplegables con su valor a la vista.
  const grupos = [];
  for (const field of fields) {
    if (field.type === 'people' || field.type === 'hidden') {
      grupos.push({ suelto: field });
      continue;
    }
    const sec = field.section || null;
    const ult = grupos[grupos.length - 1];
    if (ult && !ult.suelto && ult.section === sec) ult.fields.push(field);
    else grupos.push({ section: sec, fields: [field] });
  }
  const primero = grupos.findIndex((g) => !g.suelto);
  const resumen = (campos, wrap) => {
    const vals = campos.map((f) => {
      const el = form.elements[f.name];
      if (!el) return '';
      if (f.type === 'checkbox') return el.checked ? 'Sí' : '';
      if (f.type === 'date' && el.value) return fmtDate(el.value);
      if (el.tagName === 'SELECT') return el.selectedOptions[0] && el.value ? el.selectedOptions[0].textContent : '';
      return (el.value || '').trim();
    });
    const lleno = vals.filter(Boolean);
    if (campos.length === 1) return lleno[0] ? lleno[0].slice(0, 28) : 'Opcional';
    return lleno.length ? lleno.length + ' de ' + campos.length : 'Opcional';
  };
  grupos.forEach((g, i) => {
    if (g.suelto) {
      addField(g.suelto);
      list = null;
      return;
    }
    const abierto = i === primero || g.fields.some((f) => f.required || f.principal);
    list = h('div', { class: 'list' });
    if (abierto) {
      const wrap = h('section', { class: 'section' });
      if (g.section) wrap.append(h('div', { class: 'section__header' }, g.section));
      wrap.append(list);
      form.append(wrap);
      g.fields.forEach(addField);
      return;
    }
    g.fields.forEach(addField);
    const val = h('small', { class: 'opt__val' });
    const det = h(
      'details',
      { class: 'opt' },
      h('summary', { class: 'opt__head' }, h('span', { class: 'opt__ic' }, icon(iconoSeccion(g.section), { size: 18, strokeWidth: 2 })), h('b', {}, g.section || 'Más datos'), val, icon('chevron', { size: 16, strokeWidth: 2.4 })),
      h('div', { class: 'opt__body' }, list)
    );
    form.append(det);
    const pintar = () => (val.textContent = resumen(g.fields));
    det.addEventListener('input', pintar);
    det.addEventListener('change', pintar);
    queueMicrotask(pintar);
  });
  return form;
}

export function openForm({ title, fields, values = {}, onSubmit, submitText = 'Guardar', onDelete, deleteText = 'Eliminar' }) {
  const form = buildForm(fields, values);
  const formId = 'sheetform_' + Math.random().toString(36).slice(2, 8);
  form.setAttribute('id', formId);

  let overlay;
  const close = () => exitOverlay(overlay);
  const cancel = h('button', { class: 'nav-btn', type: 'button', onClick: close }, 'Cancelar');
  const done = h('button', { class: 'nav-btn nav-btn--strong', type: 'submit' }, submitText);
  done.setAttribute('form', formId);
  botonCirculo(cancel);
  botonCirculo(done);

  if (onDelete) {
    form.append(
      h(
        'div',
        { class: 'form__danger' },
        h(
          'button',
          {
            class: 'btn btn--danger-soft btn--block',
            type: 'button',
            onClick: async () => {
              const ok = await onDelete();
              if (ok !== false) close();
            },
          },
          icon('papelera', { size: 18, strokeWidth: 2 }),
          deleteText
        )
      )
    );
  }
  form.append(h('button', { class: 'btn btn--primary btn--block form__submit', type: 'submit' }, submitText));

  const sheet = h(
    'div',
    { class: 'sheet' },
    h('div', { class: 'sheet__grabber' }),
    h('div', { class: 'sheet__nav' }, cancel, h('div', { class: 'sheet__title' }, title || ''), done),
    h('div', { class: 'sheet__body' }, form)
  );
  overlay = h('div', { class: 'sheet-overlay' }, sheet);

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const data = {};
    for (const field of fields) {
      const input = form.elements[field.name];
      if (!input || field.type === 'people') continue;
      if (field.type === 'checkbox') data[field.name] = input.checked;
      else if (field.type === 'number') data[field.name] = input.value === '' ? '' : Number(input.value);
      else if (field.type === 'password') data[field.name] = input.value || '';
      else data[field.name] = (input.value || '').trim();
    }
    for (const sec of form._peopleFields || []) {
      data[sec._name] = sec._people.filter((b) => b.cb.checked).map((b) => b.name);
    }
    for (const field of fields) {
      if (field.required && (data[field.name] === '' || data[field.name] == null)) {
        toast('Completa: ' + field.label, 'error');
        const el = form.elements[field.name];
        if (el && el.focus) {
          el.focus();
          el.closest('.field')?.classList.add('field--invalid');
          setTimeout(() => el.closest('.field')?.classList.remove('field--invalid'), 1600);
        }
        return;
      }
    }
    busy = true;
    done.disabled = true;
    try {
      const result = await onSubmit(data);
      if (result !== false) close();
    } catch (err) {
      console.error(err);
      toast(err.message || 'Error al guardar', 'error');
    } finally {
      busy = false;
      done.disabled = false;
    }
  });

  mountOverlay(overlay);
  const first = sheet.querySelector('input:not([type=hidden]),select,textarea');
  if (first && window.innerWidth >= 640) setTimeout(() => first.focus(), 120);
  return form;
}

export function mapsUrl(lugar) {
  const { lat = '', lng = '', direccion = '', nombre = '' } = lugar || {};
  const hasCoords = lat !== '' && lng !== '' && lat != null && lng != null;
  const query = hasCoords ? `${lat},${lng}` : `${nombre} ${direccion} España`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function emptyState(iconName, message, actionLabel, action) {
  return h(
    'div',
    { class: 'empty' },
    icon(iconName || 'mapa', { size: 44, strokeWidth: 1.4, cls: 'empty__icon' }),
    h('p', {}, message),
    actionLabel ? h('button', { class: 'btn btn--primary', onClick: action }, actionLabel) : null
  );
}

export function openDocViewer(blob, { type = 'pdf', nombre = '' } = {}) {
  const url = URL.createObjectURL(blob);
  const overlay = h('div', { class: 'docview' });
  const head = h(
    'div',
    { class: 'docview__head' },
    h('button', { class: 'nav-btn docview__close', onClick: () => { URL.revokeObjectURL(url); closeTopOverlay(); } }, '‹ Volver'),
    h('div', { class: 'docview__title' }, nombre || 'Documento')
  );
  const content = type === 'imagen'
    ? h('img', { class: 'docview__img', src: url, alt: nombre || '' })
    : h('iframe', { class: 'docview__frame', src: url });
  overlay.append(head, content);
  document.body.append(overlay);
  lockScroll();
  enterOverlay(overlay);
  return overlay;
}

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}

const AVATAR_COLORS = ['coral', 'sea', 'sun', 'olive', 'plum', 'teal', 'rose'];
export function avatarColor(name) {
  let n = 0;
  for (const c of String(name || '')) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

export function avatar(name, size = 'md') {
  return h('span', { class: 'avatar avatar--' + size + ' avatar--' + avatarColor(name), title: name }, initials(name));
}

export function currentPerson() {
  return getSetting('currentPerson') || '';
}

export function ensurePerson(onDone) {
  const current = getSetting('currentPerson');
  const people = getSetting('people') || [];
  if (current) {
    if (onDone) onDone(current);
    return;
  }
  if (!people.length) {
    if (onDone) onDone(null);
    return;
  }
  actionSheet({
    title: '¿Quién eres?',
    items: people.map((p) => ({
      label: p,
      onClick: () => {
        setSetting('currentPerson', p);
        toast('Hola, ' + p, 'success');
        if (onDone) onDone(p);
      },
    })),
  });
}
