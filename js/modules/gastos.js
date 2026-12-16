import { h, openForm, confirmDialog, fmtMoney, fmtDate, todayISO, toast, attachContextMenu, localISO, addDaysISO, avatar, avatarColor, icon } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { all as settingsAll, get as getSetting } from '../settings.js';
import { section, row, list, empty, chips } from './common.js';

export const meta = { key: 'gastos', label: 'Gastos', icon: 'euro' };

const METODOS_DEFAULT = ['Efectivo', 'Tarjeta', 'Bizum', 'Otro'];
const CATEGORIAS_DEFAULT = ['Transporte', 'Alojamiento', 'Comida', 'Entradas', 'Compras', 'Salud', 'Otros'];
const CAT_STYLE = {
  Transporte: ['tren', 'teal'],
  Alojamiento: ['casa', 'plum'],
  Comida: ['cubiertos', 'sun'],
  Entradas: ['documentos', 'coral'],
  Compras: ['bolsa', 'rose'],
  Salud: ['info', 'red'],
  Otros: ['info', 'gray'],
};
const CAT_COLOR = {
  Transporte: 'var(--c-teal)',
  Alojamiento: 'var(--c-plum)',
  Comida: 'var(--c-sun)',
  Entradas: 'var(--c-coral)',
  Compras: 'var(--c-rose)',
  Salud: 'var(--c-red)',
  Otros: 'var(--c-gray)',
};
const EXTRA_COLORS = ['var(--c-sea)', 'var(--c-olive)', 'var(--c-teal)', 'var(--c-plum)', 'var(--c-rose)'];
function catColor(k, i = 0) {
  return CAT_COLOR[k] || EXTRA_COLORS[i % EXTRA_COLORS.length];
}

const baseCurrency = () => settingsAll().currency;
const rates = () => settingsAll().rates;
const people = () => getSetting('people') || [];
const metodos = () => getSetting('metodos') || METODOS_DEFAULT;
const categorias = () => getSetting('gastoCategories') || CATEGORIAS_DEFAULT;

export function toBase(monto, moneda) {
  const r = rates();
  const base = baseCurrency();
  const rate = r[moneda] || 1;
  const baseRate = r[base] || 1;
  return (Number(monto) || 0) * (baseRate / rate);
}

function allPeopleSet(items) {
  const set = new Set(people());
  items.forEach((g) => {
    if (g.pagado_por) set.add(g.pagado_por);
    if (Array.isArray(g.participantes)) g.participantes.forEach((p) => set.add(p));
  });
  return [...set];
}

export function participantsOf(g, all) {
  if (Array.isArray(g.participantes) && g.participantes.length) return g.participantes;
  return all || people();
}

export function paidByPerson(items) {
  const names = allPeopleSet(items);
  return names.map((p) => ({
    label: p,
    value: items.filter((g) => (g.pagado_por || '') === p).reduce((s, g) => s + toBase(g.monto, g.moneda), 0),
  }));
}

export function computeBalances(items) {
  const names = allPeopleSet(items);
  const bal = new Map(names.map((p) => [p, 0]));
  for (const g of items) {
    const amt = toBase(g.monto, g.moneda);
    const payer = g.pagado_por;
    if (payer) bal.set(payer, (bal.get(payer) || 0) + amt);
    const parts = participantsOf(g, names);
    if (parts.length) {
      const share = amt / parts.length;
      for (const p of parts) bal.set(p, (bal.get(p) || 0) - share);
    }
  }
  return bal;
}

export function settle(balances) {
  const debtors = [];
  const creditors = [];
  for (const [name, v] of balances) {
    const r = Math.round(v * 100) / 100;
    if (r < -0.005) debtors.push({ name, v: -r });
    else if (r > 0.005) creditors.push({ name, v: r });
  }
  debtors.sort((a, b) => b.v - a.v);
  creditors.sort((a, b) => b.v - a.v);
  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].v, creditors[j].v);
    transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: Math.round(pay * 100) / 100 });
    debtors[i].v -= pay;
    creditors[j].v -= pay;
    if (debtors[i].v < 0.005) i++;
    if (creditors[j].v < 0.005) j++;
  }
  return transfers;
}

function styleFor(cat) {
  const [iconName, iconColor] = CAT_STYLE[cat] || CAT_STYLE.Otros;
  return { iconName, iconColor };
}

function distinctCategories(items) {
  const set = new Set(categorias());
  items.forEach((g) => g.categoria && set.add(g.categoria));
  return [...set];
}

function distinctPayers(items) {
  const set = new Set(people());
  items.forEach((g) => g.pagado_por && set.add(g.pagado_por));
  return [...set];
}

function fieldsFor(items) {
  return [
    { name: 'fecha', label: 'Fecha', type: 'date', required: true, section: 'Gasto' },
    { name: 'descripcion', label: 'Descripción', required: true, section: 'Gasto' },
    { name: 'categoria', label: 'Tipo de gasto', type: 'combobox', options: distinctCategories(items), required: true, section: 'Gasto' },
    { name: 'monto', label: 'Monto', type: 'number', required: true, section: 'Importe' },
    { name: 'moneda', label: 'Moneda', type: 'select', options: Object.keys(rates()), section: 'Importe' },
    { name: 'metodo', label: 'Método', type: 'select', options: metodos(), section: 'Importe' },
    { name: 'pagado_por', label: 'Pagado por', type: 'combobox', options: distinctPayers(items), section: 'Importe' },
    { name: 'participantes', label: 'Dividir entre', type: 'people', options: distinctPayers(items) },
    { name: 'nota', label: 'Notas', type: 'textarea', section: 'Notas' },
    { name: 'id', type: 'hidden' },
  ];
}

export function create() {
  openForm({
    title: 'Nuevo gasto',
    values: { fecha: todayISO(), moneda: baseCurrency(), pagado_por: getSetting('currentPerson') || '' },
    fields: fieldsFor(storeList('gastos')),
    onSubmit: async (data) => {
      await save('gastos', data);
      toast('Gasto guardado', 'success');
    },
  });
}

function edit(item) {
  openForm({
    title: 'Editar gasto',
    values: item,
    fields: fieldsFor(storeList('gastos')),
    onSubmit: async (data) => {
      await save('gastos', data);
      toast('Gasto guardado', 'success');
    },
    onDelete: () => removeItem(item),
  });
}

async function removeItem(g) {
  if (await confirmDialog('¿Eliminar «' + g.descripcion + '»?', { title: 'Eliminar gasto' })) {
    await remove(g.id);
    toast('Eliminado', 'success');
    return true;
  }
  return false;
}

export function primaryAction() {
  return { icon: 'plus', label: 'Añadir gasto', onClick: create };
}

let view = 'lista';
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

function barList(items) {
  const max = Math.max(...items.map((i) => i.value), 0);
  const wrap = h('div', { class: 'list' });
  items.forEach((it, idx) => {
    const pct = max ? Math.round((it.value / max) * 100) : 0;
    wrap.append(
      h(
        'div',
        { class: 'bar-item' + (idx ? ' bar-item--sep' : '') },
        h(
          'div',
          { class: 'bar-item__top' },
          h('span', { class: 'bar-item__label' }, it.avatar ? avatar(it.avatar, 'xs') : null, it.label),
          h('span', { class: 'bar-item__val' }, fmtMoney(it.value, baseCurrency()) + (it.sub ? ' · ' + it.sub : ''))
        ),
        h('div', { class: 'bar' }, h('span', { style: { width: pct + '%', background: it.color || 'var(--accent)' } }))
      )
    );
  });
  return wrap;
}

function weekMonday(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d)) return dateStr;
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return localISO(d);
}

function resumenView(items) {
  const frag = h('div', {});
  const total = items.reduce((s, g) => s + toBase(g.monto, g.moneda), 0);

  const porTipoMap = new Map();
  for (const g of items) {
    const k = g.categoria || 'Otros';
    porTipoMap.set(k, (porTipoMap.get(k) || 0) + toBase(g.monto, g.moneda));
  }
  const tipos = [...porTipoMap.entries()].sort((a, b) => b[1] - a[1]);
  let acc = 0;
  const stops = tipos.map(([k, v], i) => {
    const from = total ? (acc / total) * 100 : 0;
    acc += v;
    const to = total ? (acc / total) * 100 : 0;
    return `${catColor(k, i)} ${from}% ${to}%`;
  });
  frag.append(
    section(
      'Por tipo de gasto',
      h(
        'div',
        { class: 'card donut-card' },
        h(
          'div',
          { class: 'donut', style: { background: `conic-gradient(${stops.join(', ') || 'var(--fill) 0 100%'})` } },
          h('div', { class: 'donut__hole' }, h('small', {}, 'Total'), h('b', {}, fmtMoney(total, baseCurrency())))
        ),
        h(
          'div',
          { class: 'legend' },
          ...tipos.map(([k, v], i) =>
            h(
              'div',
              { class: 'legend__item' },
              h('i', { style: { background: catColor(k, i) } }),
              h('span', { class: 'legend__label' }, k),
              h('span', { class: 'legend__val' }, total ? Math.round((v / total) * 100) + '%' : '')
            )
          )
        )
      )
    )
  );

  const payers = distinctPayers(items);
  const porPersona = payers
    .map((p) => ({
      label: p,
      value: items.filter((g) => (g.pagado_por || '') === p).reduce((s, g) => s + toBase(g.monto, g.moneda), 0),
      count: items.filter((g) => (g.pagado_por || '') === p).length,
    }))
    .sort((a, b) => b.value - a.value);
  frag.append(
    section('Pagado por persona', barList(porPersona.map((p) => ({ ...p, sub: p.count + (p.count === 1 ? ' pago' : ' pagos'), color: 'var(--c-' + avatarColor(p.label) + ')', avatar: p.label }))))
  );

  const balances = computeBalances(items);
  const transfers = settle(balances);
  const balRows = [...balances.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) =>
      row({
        leading: avatar(name),
        title: name,
        sub: Math.abs(v) < 0.005 ? 'en paz' : v > 0 ? 'le deben' : 'debe',
        detail: (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + fmtMoney(Math.abs(v), baseCurrency()),
        detailStrong: true,
        className: v > 0.005 ? 'row--pos' : v < -0.005 ? 'row--neg' : '',
      })
    );
  const debtRows = transfers.length
    ? h(
        'div',
        { class: 'transfers' },
        ...transfers.map((t) =>
          h(
            'div',
            { class: 'transfer' },
            avatar(t.from, 'sm'),
            h('span', { class: 'transfer__name' }, t.from),
            h('span', { class: 'transfer__arrow' }, icon('flecha', { size: 16, strokeWidth: 2.2 })),
            avatar(t.to, 'sm'),
            h('span', { class: 'transfer__name' }, t.to),
            h('b', { class: 'transfer__amt' }, fmtMoney(t.amount, baseCurrency()))
          )
        )
      )
    : list(row({ iconName: 'check', iconColor: 'olive', title: 'Todo cuadra', sub: 'No hay deudas pendientes' }));
  frag.append(section('Quién debe a quién', debtRows, transfers.length ? 'Pagos mínimos para quedar a mano.' : null));
  frag.append(section('Saldo de cada persona', list(...balRows)));

  const porDia = new Map();
  for (const g of items) {
    const k = g.fecha || 'Sin fecha';
    porDia.set(k, (porDia.get(k) || 0) + toBase(g.monto, g.moneda));
  }
  const dias = [...porDia.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  frag.append(
    section(
      'Por día',
      list(
        ...dias.map(([fecha, v]) => {
          const n = items.filter((g) => g.fecha === fecha).length;
          return row({ iconName: 'reloj', iconColor: 'gray', title: fecha === 'Sin fecha' ? fecha : fmtDate(fecha), sub: n + (n === 1 ? ' gasto' : ' gastos'), detail: fmtMoney(v, baseCurrency()), detailStrong: true });
        })
      )
    )
  );

  const porSemana = new Map();
  for (const g of items) {
    if (!g.fecha) continue;
    const k = weekMonday(g.fecha);
    porSemana.set(k, (porSemana.get(k) || 0) + toBase(g.monto, g.moneda));
  }
  const semanas = [...porSemana.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  frag.append(
    section(
      'Por semana',
      list(
        ...semanas.map(([lunes, v]) => {
          const label = 'Semana del ' + fmtDate(lunes);
          return row({ iconName: 'calendario', iconColor: 'sea', title: label, sub: fmtDate(lunes) + ' – ' + fmtDate(addDaysISO(lunes, 6)), detail: fmtMoney(v, baseCurrency()), detailStrong: true });
        })
      )
    )
  );

  return frag;
}

let catFilter = 'Todas';

function listaView(allItems) {
  const frag = h('div', {});
  const cats = new Map();
  for (const g of allItems) {
    const k = g.categoria || 'Otros';
    cats.set(k, (cats.get(k) || 0) + 1);
  }
  if (catFilter !== 'Todas' && !cats.has(catFilter)) catFilter = 'Todas';
  if (cats.size > 1) {
    frag.append(
      chips(
        [{ value: 'Todas', label: 'Todas', count: allItems.length }, ...[...cats.entries()].map(([k, n]) => ({ value: k, label: k, count: n }))],
        catFilter,
        (v) => {
          catFilter = v;
          refresh();
        },
        { className: 'chips--scroll' }
      )
    );
  }
  const items = catFilter === 'Todas' ? allItems : allItems.filter((g) => (g.categoria || 'Otros') === catFilter);
  const groups = new Map();
  for (const g of items) {
    const key = g.fecha || 'Sin fecha';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(g);
  }
  for (const [fecha, listItems] of [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const dayTotal = listItems.reduce((s, g) => s + toBase(g.monto, g.moneda), 0);
    const rows = listItems.map((g) => {
      const st = styleFor(g.categoria);
      const foreign = g.moneda && g.moneda !== baseCurrency();
      const r = row({
        iconName: st.iconName,
        iconColor: st.iconColor,
        title: g.descripcion,
        sub: [g.pagado_por ? 'Pagó ' + g.pagado_por : '', g.categoria, g.metodo].filter(Boolean).join(' · ') || null,
        accessory: h(
          'span',
          { class: 'amount' },
          h('b', {}, fmtMoney(g.monto, g.moneda || baseCurrency())),
          foreign ? h('small', {}, '≈ ' + fmtMoney(toBase(g.monto, g.moneda), baseCurrency())) : null
        ),
        onClick: () => edit(g),
      });
      attachContextMenu(r, () => [
        { icon: 'lapiz', label: 'Editar', onClick: () => edit(g) },
        {
          icon: 'plus',
          label: 'Duplicar',
          onClick: async () => {
            const copy = { ...g, fecha: todayISO() };
            delete copy.id;
            delete copy.created_at;
            await save('gastos', copy);
            toast('Gasto duplicado para hoy', 'success');
          },
        },
        { icon: 'papelera', label: 'Eliminar', danger: true, onClick: () => removeItem(g) },
      ]);
      return r;
    });
    const label = fecha === 'Sin fecha' ? fecha : fecha === todayISO() ? 'Hoy · ' + fmtDate(fecha) : fmtDate(fecha);
    frag.append(
      h(
        'section',
        { class: 'section' },
        h('div', { class: 'section__header section__header--row' }, h('span', {}, label), h('span', { class: 'section__total' }, fmtMoney(dayTotal, baseCurrency()))),
        list(...rows)
      )
    );
  }
  return frag;
}

function summaryHero(items) {
  const total = items.reduce((s, g) => s + toBase(g.monto, g.moneda), 0);
  const hoy = items.filter((g) => g.fecha === todayISO()).reduce((s, g) => s + toBase(g.monto, g.moneda), 0);
  const dias = new Set(items.map((g) => g.fecha).filter(Boolean)).size;
  const media = dias ? total / dias : 0;
  return h(
    'div',
    { class: 'money-hero' },
    h('span', { class: 'money-hero__label' }, 'Total del viaje'),
    h('span', { class: 'money-hero__value' }, fmtMoney(total, baseCurrency())),
    h(
      'div',
      { class: 'money-hero__row' },
      h('span', {}, h('small', {}, 'Hoy'), h('b', {}, fmtMoney(hoy, baseCurrency()))),
      h('span', {}, h('small', {}, 'Media por día'), h('b', {}, fmtMoney(media, baseCurrency()))),
      h('span', {}, h('small', {}, 'Gastos'), h('b', {}, String(items.length)))
    )
  );
}

export function subtitle() {
  return 'Moneda base ' + baseCurrency() + ' · ' + people().length + ' personas';
}

export function render() {
  const items = storeList('gastos');
  const frag = h('div', {});
  if (items.length) frag.append(summaryHero(items));

  const seg = h(
    'div',
    { class: 'segmented' },
    h('button', { class: view === 'lista' ? 'active' : '', type: 'button', onClick: () => { view = 'lista'; refresh(); } }, 'Movimientos'),
    h('button', { class: view === 'resumen' ? 'active' : '', type: 'button', onClick: () => { view = 'resumen'; refresh(); } }, 'Resumen y deudas')
  );
  frag.append(seg);

  if (!items.length) {
    frag.append(empty('euro', 'Aún no registras gastos.', 'Añadir gasto', create));
    return frag;
  }

  frag.append(view === 'lista' ? listaView(items) : resumenView(items));
  return frag;
}
