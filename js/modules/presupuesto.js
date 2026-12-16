// Presupuesto personal: total del viaje y por día. Cada persona configura el suyo.
import { h, icon, openForm, toast, fmtMoney, todayISO } from '../ui.js';
import { list as storeList, save } from '../store.js';
import { get as getSetting, all as settingsAll } from '../settings.js';
import { myShareCents } from '../split.js';
import { penNote } from '../fx.js';

const me = () => getSetting('currentPerson') || '';
const base = () => settingsAll().currency;

export function myBudget() {
  const p = me();
  if (!p) return null;
  return storeList('presupuestos').find((b) => b.persona === p) || null;
}

function spent(filterFn) {
  const items = storeList('gastos').filter(filterFn || (() => true));
  const everyone = [...new Set([...(getSetting('people') || []), ...storeList('gastos').flatMap((g) => [g.pagado_por, ...(g.participantes || [])])].filter(Boolean))];
  return myShareCents(items, me(), { everyone, base: base(), rates: settingsAll().rates }) / 100;
}

export function openBudgetForm() {
  if (!me()) return toast('Primero elige quién eres en Configuración', 'error');
  const b = myBudget() || {};
  openForm({
    title: 'Mi presupuesto',
    values: { total: b.total ?? '', diario: b.diario ?? '' },
    fields: [
      { name: 'total', label: 'Total del viaje (' + base() + ')', type: 'number', section: 'Presupuesto de ' + me(), placeholder: 'Ej.: 2500' },
      { name: 'diario', label: 'Por día (' + base() + ')', type: 'number', section: 'Presupuesto de ' + me(), placeholder: 'Ej.: 120' },
    ],
    submitText: 'Guardar',
    onSubmit: async (data) => {
      await save('presupuestos', { ...b, persona: me(), total: Number(data.total) || 0, diario: Number(data.diario) || 0 });
      toast('Presupuesto guardado', 'success');
    },
  });
}

function bar(label, used, limit) {
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  const level = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
  const left = limit - used;
  return h(
    'div',
    { class: 'budget__item budget__item--' + level },
    h(
      'div',
      { class: 'budget__top' },
      h('span', { class: 'budget__label' }, label),
      h('span', { class: 'budget__nums' }, h('b', {}, fmtMoney(used, base())), ' de ' + fmtMoney(limit, base()))
    ),
    h('div', { class: 'budget__bar' }, h('span', { style: { width: Math.min(100, pct).toFixed(1) + '%' } })),
    h(
      'div',
      { class: 'budget__foot' },
      h('span', {}, left >= 0 ? 'Te quedan ' + fmtMoney(left, base()) : 'Te has pasado ' + fmtMoney(-left, base())),
      h('span', {}, Math.round(pct) + '%')
    ),
    penNote(used, { verb: 'Llevas gastado' })
  );
}

// Tarjeta con las barras de presupuesto (o invitación a configurarlo)
export function budgetCard({ compact = false } = {}) {
  if (!me()) return null;
  const b = myBudget();
  if (!b || (!b.total && !b.diario)) {
    return h(
      'button',
      { class: 'budget budget--empty', type: 'button', onClick: openBudgetForm },
      h('span', { class: 'budget__ic' }, icon('grafica', { size: 20, strokeWidth: 2 })),
      h('span', { class: 'budget__txt' }, h('b', {}, 'Pon tu presupuesto'), h('small', {}, 'Total del viaje y por día, con barra de lo que llevas')),
      icon('chevron', { size: 17, strokeWidth: 2.4 })
    );
  }
  const hoy = todayISO();
  return h(
    'div',
    { class: 'budget' + (compact ? ' budget--compact' : '') },
    h('div', { class: 'budget__head' }, h('b', {}, 'Mi presupuesto'), h('button', { class: 'link-btn', type: 'button', onClick: openBudgetForm }, 'Editar')),
    b.total ? bar('Total del viaje', spent(), Number(b.total)) : null,
    b.diario ? bar('Hoy', spent((g) => g.fecha === hoy), Number(b.diario)) : null
  );
}
