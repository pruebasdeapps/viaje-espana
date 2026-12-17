import { h, icon, toast, fmtMoney } from '../ui.js';
import { mapUrl, directionsUrl, streetViewUrl, photosUrl, telUrl, share, calendarUrl, openExternal } from '../platform.js';
import { get as getSetting } from '../settings.js';

export function iconTile(name, color = 'tint') {
  return h('span', { class: 'row__icon row__icon--' + color }, icon(name, { size: 19, strokeWidth: 2 }));
}

export function badge(text, kind) {
  if (text == null || text === '') return null;
  return h('span', { class: 'badge' + (kind ? ' badge--' + kind : '') }, text);
}

export function list(...rows) {
  const el = h('div', { class: 'list' });
  for (const r of rows.flat()) if (r) el.append(r);
  return el;
}

export function section(title, content, footer, action) {
  return h(
    'section',
    { class: 'section' },
    title || action
      ? h(
          'div',
          { class: 'section__header' + (action ? ' section__header--row' : '') },
          h('span', {}, title || ''),
          action ? h('button', { class: 'link-btn', type: 'button', onClick: action.onClick }, action.label) : null
        )
      : null,
    content,
    footer ? h('div', { class: 'section__footer' }, footer) : null
  );
}

export function row({
  iconName,
  iconColor = 'tint',
  leading,
  title,
  sub,
  note,
  detail,
  detailStrong = false,
  chevron = false,
  onClick,
  accessory,
  wrap = false,
  done = false,
  className = '',
  href,
} = {}) {
  const tag = href ? 'a' : 'div';
  const interactive = !!(onClick || href);
  const props = {
    class:
      'row' +
      (interactive ? ' row--link' : '') +
      (wrap ? ' row--wrap' : '') +
      (done ? ' row--done' : '') +
      (className ? ' ' + className : ''),
  };
  if (href) {
    props.href = href;
    props.target = '_blank';
    props.rel = 'noopener';
  } else if (onClick) {
    // Con controles dentro (accessory), el rol de botón va solo en la zona de texto,
    // para no anidar botones dentro de un botón.
    if (!accessory) {
      props.role = 'button';
      props.tabindex = '0';
    }
    props.onClick = (e) => {
      if (e.target.closest('button, a, input, label, select') && e.target.closest('button, a, input, label, select') !== e.currentTarget) return;
      onClick(e);
    };
    props.onKeydown = (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && (e.target === e.currentTarget || e.target.classList.contains('row__main'))) {
        e.preventDefault();
        onClick(e);
      }
    };
  }
  return h(
    tag,
    props,
    leading || (iconName ? iconTile(iconName, iconColor) : null),
    h(
      'div',
      accessory && onClick && !href ? { class: 'row__main', role: 'button', tabindex: '0' } : { class: 'row__main' },
      title != null ? h('div', { class: 'row__title' + (done ? ' row__title--done' : '') }, title) : null,
      sub != null && sub !== '' ? h('div', { class: 'row__sub' }, sub) : null,
      note != null && note !== '' ? h('div', { class: 'row__note' }, note) : null
    ),
    detail != null && detail !== '' ? h('span', { class: 'row__detail' + (detailStrong ? ' row__detail--strong' : '') }, detail) : null,
    accessory || null,
    chevron ? h('span', { class: 'row__chevron' }, icon('chevron', { size: 17, strokeWidth: 2.4 })) : null
  );
}

export function checkEl(checked, onChange, label = 'Marcar como hecho') {
  const btn = h(
    'button',
    {
      class: 'check' + (checked ? ' check--on' : ''),
      type: 'button',
      role: 'checkbox',
      'aria-checked': checked ? 'true' : 'false',
      'aria-label': label,
      onClick: (e) => {
        e.stopPropagation();
        const next = !btn.classList.contains('check--on');
        btn.classList.toggle('check--on', next);
        btn.setAttribute('aria-checked', next ? 'true' : 'false');
        btn.classList.add('check--pop');
        navigator.vibrate && navigator.vibrate(6);
        setTimeout(() => onChange(next), 180);
      },
    },
    icon('check', { size: 16, strokeWidth: 3 })
  );
  return btn;
}

export function statTile({ iconName, color = 'sea', label, value, sub, onClick }) {
  return h(
    onClick ? 'button' : 'div',
    { class: 'stat stat--' + color + (onClick ? ' stat--link' : ''), type: onClick ? 'button' : null, onClick },
    h('span', { class: 'stat__ic' }, icon(iconName, { size: 18, strokeWidth: 2 })),
    h('span', { class: 'stat__value' }, value),
    h('span', { class: 'stat__label' }, label),
    sub ? h('span', { class: 'stat__sub' }, sub) : null
  );
}

export function chips(options, active, onPick, { className = '' } = {}) {
  return h(
    'div',
    { class: 'chips ' + className },
    ...options.map((o) => {
      const value = typeof o === 'string' ? o : o.value;
      const label = typeof o === 'string' ? o : o.label;
      const count = typeof o === 'object' ? o.count : null;
      return h(
        'button',
        { class: 'chip' + (value === active ? ' chip--active' : ''), type: 'button', onClick: () => onPick(value) },
        label,
        count != null ? h('span', { class: 'chip__count' }, String(count)) : null
      );
    })
  );
}

export function progressRing(pct, size = 34) {
  const r = 15.5;
  const c = 2 * Math.PI * r;
  const svg = `<svg viewBox="0 0 36 36" width="${size}" height="${size}" aria-hidden="true"><circle cx="18" cy="18" r="${r}" class="ring__track"/><circle cx="18" cy="18" r="${r}" class="ring__bar" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/></svg>`;
  return h('span', { class: 'ring' + (pct >= 100 ? ' ring--done' : ''), html: svg + `<b>${pct >= 100 ? '✓' : Math.round(pct) + ''}</b>` });
}

export function stars(rating) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  if (!n) return null;
  return h('span', { class: 'stars' }, ...Array.from({ length: 5 }, (_, i) => icon(i < n ? 'estrellaLlena' : 'estrella', { size: 13, fill: i < n })));
}

export function empty(iconName, message, actionLabel, action) {
  return h(
    'div',
    { class: 'empty' },
    h('span', { class: 'empty__icon' }, icon(iconName || 'mapa', { size: 34, strokeWidth: 1.6 })),
    h('p', {}, message),
    actionLabel ? h('button', { class: 'btn btn--primary', type: 'button', onClick: action }, icon('plus', { size: 18, strokeWidth: 2.4 }), actionLabel) : null
  );
}

export function placeActions(lugar, { calendarItem, extra = [] } = {}) {
  const items = [];
  items.push({ icon: 'navegar', label: 'Cómo llegar', onClick: () => openExternal(directionsUrl(lugar)) });
  items.push({ icon: 'mapa', label: 'Ver en el mapa', onClick: () => openExternal(mapUrl(lugar)) });
  if (getSetting('showStreetView')) {
    const sv = streetViewUrl(lugar);
    if (sv) items.push({ icon: 'ubicacion', label: 'Street View', onClick: () => openExternal(sv) });
  }
  items.push({ icon: 'camara', label: 'Ver fotos', onClick: () => openExternal(photosUrl(lugar)) });
  if (lugar.telefono) items.push({ icon: 'telefono', label: 'Llamar', onClick: () => openExternal(telUrl(lugar.telefono)) });
  if (lugar.direccion) {
    items.push({
      icon: 'clip', label: 'Copiar dirección',
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(lugar.direccion);
          toast('Dirección copiada', 'success');
        } catch (_) {
          toast('No se pudo copiar', 'error');
        }
      },
    });
  }
  items.push({
    icon: 'compartir', label: 'Compartir',
    onClick: async () => {
      const r = await share({
        title: lugar.nombre || 'Lugar',
        text: [lugar.nombre, lugar.direccion].filter(Boolean).join(' · '),
        url: mapUrl(lugar),
      });
      if (r === 'copied') toast('Enlace copiado', 'success');
    },
  });
  if (calendarItem) items.push({ icon: 'calendario', label: 'Añadir al calendario', onClick: () => openExternal(calendarUrl(calendarItem)) });
  return [...items, ...extra];
}

export function mapButton(lugar) {
  return h(
    'button',
    {
      class: 'icon-btn',
      title: 'Abrir en Google Maps',
      type: 'button',
      'aria-label': 'Abrir en Google Maps',
      onClick: (e) => {
        e.stopPropagation();
        openExternal(mapUrl(lugar));
      },
    },
    icon('navegar', { size: 20, strokeWidth: 1.9 })
  );
}

export function switchEl(checked, onChange, label = 'Activar o desactivar') {
  return h(
    'label',
    { class: 'switch', onClick: (e) => e.stopPropagation() },
    h('input', { type: 'checkbox', role: 'switch', 'aria-label': label, checked: !!checked, onChange: (e) => onChange(e.target.checked) }),
    h('span', {})
  );
}

export function barChart(items, { currency = 'EUR' } = {}) {
  const max = Math.max(...items.map((i) => i.value), 0.01);
  const wrap = h('div', { class: 'chart' });
  for (const it of items) {
    const pct = Math.max(5, Math.round((it.value / max) * 100));
    wrap.append(
      h(
        'div',
        { class: 'chart__col' },
        h('span', { class: 'chart__val' }, fmtMoney(it.value, currency)),
        h('div', { class: 'chart__track' }, h('div', { class: 'chart__bar' + (it.colorClass ? ' chart__bar--' + it.colorClass : ''), style: { height: pct + '%', background: it.color || null } })),
        h('span', { class: 'chart__label' }, it.label)
      )
    );
  }
  return wrap;
}

// Selector del grupo «Plan»: Itinerario · Mapa · Lugares.
export function planSeg(active) {
  const items = [['itinerario', 'Itinerario'], ['mapa', 'Mapa'], ['lugares', 'Lugares']];
  return h(
    'div',
    { class: 'segmented plan-seg' },
    ...items.map(([k, l]) => h('a', { class: k === active ? 'active' : '', href: '#/' + k, 'aria-current': k === active ? 'page' : null }, l))
  );
}
