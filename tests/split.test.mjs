// Pruebas del reparto de gastos:  node tests/split.test.mjs
import assert from 'node:assert/strict';
import { balancesCents, settleCents, settleProporcionalCents, sharesOf, myShareCents, groupTotalCents, validateSplit, amountInBase } from '../js/split.js';

const P = ['Ana', 'Bea', 'Carlos'];
const opts = { everyone: P, base: 'EUR', rates: { EUR: 1, USD: 1.08 } };
const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };

t('reparto a partes iguales sin perder céntimos', () => {
  const s = sharesOf({ participantes: P }, 10, P);
  assert.equal(sum(s), 1000);
  assert.deepEqual([...s.values()].sort(), [333, 333, 334]);
});

t('saldos suman cero y la liquidación los deja a cero', () => {
  const items = [
    { monto: 90, pagado_por: 'Ana', participantes: P },
    { monto: 30, pagado_por: 'Bea', participantes: ['Bea', 'Carlos'] },
    { monto: 10.01, pagado_por: 'Carlos', participantes: P },
  ];
  const bal = balancesCents(items, opts);
  assert.equal(sum(bal), 0);
  const tr = settleCents(bal);
  for (const x of tr) { bal.set(x.from, bal.get(x.from) + x.cents); bal.set(x.to, bal.get(x.to) - x.cents); }
  for (const v of bal.values()) assert.equal(v, 0);
});

t('un reembolso salda la deuda', () => {
  const items = [{ monto: 60, pagado_por: 'Ana', participantes: ['Ana', 'Bea'] }];
  let bal = balancesCents(items, opts);
  assert.equal(bal.get('Bea'), -3000);
  items.push({ tipo: 'reembolso', monto: 30, pagado_por: 'Bea', participantes: ['Ana'] });
  bal = balancesCents(items, opts);
  assert.equal(bal.get('Bea'), 0);
  assert.equal(bal.get('Ana'), 0);
  assert.equal(settleCents(bal).length, 0);
  assert.equal(groupTotalCents(items, opts), 6000, 'los reembolsos no cuentan como gasto');
});

t('reparto por partes (2:1)', () => {
  const g = { monto: 30, pagado_por: 'Ana', participantes: ['Ana', 'Bea'], reparto: { modo: 'partes', valores: { Ana: 2, Bea: 1 } } };
  const s = sharesOf(g, 30, P);
  assert.equal(s.get('Ana'), 2000);
  assert.equal(s.get('Bea'), 1000);
});

t('reparto por importes y validación', () => {
  const g = { monto: 50, pagado_por: 'Ana', participantes: ['Ana', 'Bea'], reparto: { modo: 'importes', valores: { Ana: 20, Bea: 30 } } };
  assert.equal(validateSplit(50, g.reparto, g.participantes), null);
  assert.match(validateSplit(40, g.reparto, g.participantes), /suman/);
  const bal = balancesCents([g], opts);
  assert.equal(bal.get('Bea'), -3000);
});

t('el tipo de cambio guardado en el gasto manda', () => {
  const g = { monto: 108, moneda: 'USD', monto_base: 100, base: 'EUR', pagado_por: 'Ana', participantes: P };
  assert.equal(amountInBase(g, { base: 'EUR', rates: { EUR: 1, USD: 2 } }), 100);
  assert.equal(amountInBase({ monto: 108, moneda: 'USD' }, opts).toFixed(2), '100.00');
});

t('ingreso: el que lo recibe lo debe al grupo', () => {
  const bal = balancesCents([{ tipo: 'ingreso', monto: 30, pagado_por: 'Ana', participantes: P }], opts);
  assert.equal(bal.get('Ana'), -2000);
  assert.equal(bal.get('Bea'), 1000);
});

t('mi parte', () => {
  const items = [{ monto: 30, pagado_por: 'Ana', participantes: P }, { tipo: 'reembolso', monto: 10, pagado_por: 'Bea', participantes: ['Ana'] }];
  assert.equal(myShareCents(items, 'Bea', opts), 1000);
});

t('liquidación proporcional: cada deudor paga a todos los acreedores y todo queda a cero', () => {
  const bal = new Map([['Claudia', 174010], ['Sebastian', 42850], ['Roberto', -58673], ['Marcela', -79469], ['Leonor', -78718]]);
  const tr = settleProporcionalCents(bal);
  const fin = new Map([...bal]);
  for (const x of tr) { fin.set(x.from, fin.get(x.from) + x.cents); fin.set(x.to, fin.get(x.to) - x.cents); }
  assert.deepEqual([...fin.values()], [0, 0, 0, 0, 0]);
  assert.ok(tr.filter((x) => x.from === 'Roberto').length === 2);
  assert.ok(tr.every((x) => x.cents > 0));
});

console.log(`\n${n} pruebas OK`);