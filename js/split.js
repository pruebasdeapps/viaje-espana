// Lógica de reparto de gastos (reparto entre personas). Sin dependencias del navegador
// para poder probarla con Node: `node tests/split.test.mjs`.
//
// Un movimiento (colección "gastos") puede ser:
//   tipo 'gasto'      → alguien paga por el grupo (lo normal)
//   tipo 'reembolso'  → alguien devuelve dinero a otra persona (salda deudas)
//   tipo 'ingreso'    → alguien recibe dinero que es de todos (devolución, venta…)
// Reparto: { modo: 'iguales' | 'partes' | 'importes', valores: { Nombre: número } }

export const TIPOS = { gasto: 'Gasto', reembolso: 'Reembolso', ingreso: 'Ingreso' };

const toCents = (n) => Math.round((Number(n) || 0) * 100);

// Importe en la moneda base. Usa el tipo de cambio guardado en el propio gasto
// (así todos los móviles ven lo mismo); si no lo tiene, usa las tasas actuales.
export function amountInBase(g, { base = 'EUR', rates = {} } = {}) {
  if (g.monto_base !== undefined && g.monto_base !== null && g.monto_base !== '' && (!g.base || g.base === base)) {
    return Number(g.monto_base) || 0;
  }
  const moneda = g.moneda || base;
  const r = Number(rates[moneda]) || 1;
  const br = Number(rates[base]) || 1;
  return (Number(g.monto) || 0) * (br / r);
}

export function participantsOf(g, everyone = []) {
  if (Array.isArray(g.participantes) && g.participantes.length) return g.participantes;
  return everyone;
}

// Reparte `cents` según pesos, sin perder céntimos (método del mayor resto).
function distribute(cents, weights) {
  const total = weights.reduce((s, w) => s + w.w, 0);
  if (!total) return new Map();
  const raw = weights.map((w) => ({ name: w.name, exact: (cents * w.w) / total }));
  const out = raw.map((r) => ({ name: r.name, c: Math.floor(r.exact), rem: r.exact - Math.floor(r.exact) }));
  let left = cents - out.reduce((s, o) => s + o.c, 0);
  const order = [...out].sort((a, b) => b.rem - a.rem || a.name.localeCompare(b.name));
  for (let i = 0; left > 0 && i < order.length; i++, left--) order[i].c += 1;
  return new Map(out.map((o) => [o.name, o.c]));
}

// Parte de cada persona en céntimos de la moneda base.
export function sharesOf(g, amountBaseValue, everyone = []) {
  const cents = toCents(amountBaseValue);
  const parts = participantsOf(g, everyone);
  const modo = (g.reparto && g.reparto.modo) || 'iguales';
  const valores = (g.reparto && g.reparto.valores) || {};
  let weights;
  if (modo === 'partes' || modo === 'importes') {
    weights = parts.map((name) => ({ name, w: Math.max(0, Number(valores[name]) || 0) })).filter((w) => w.w > 0);
    if (!weights.length) weights = parts.map((name) => ({ name, w: 1 }));
  } else {
    weights = parts.map((name) => ({ name, w: 1 }));
  }
  return distribute(cents, weights);
}

// Saldo de cada persona en céntimos: positivo = le deben, negativo = debe.
export function balancesCents(items, { everyone = [], base = 'EUR', rates = {} } = {}) {
  const names = new Set(everyone);
  for (const g of items) {
    if (g.pagado_por) names.add(g.pagado_por);
    for (const p of participantsOf(g, [])) names.add(p);
  }
  const all = [...names];
  const bal = new Map(all.map((n) => [n, 0]));
  for (const g of items) {
    const amt = amountInBase(g, { base, rates });
    const cents = toCents(amt);
    if (!cents) continue;
    const sign = g.tipo === 'ingreso' ? -1 : 1;
    if (g.pagado_por) bal.set(g.pagado_por, (bal.get(g.pagado_por) || 0) + sign * cents);
    const shares = sharesOf(g, amt, all);
    for (const [name, c] of shares) bal.set(name, (bal.get(name) || 0) - sign * c);
  }
  return bal;
}

// Transferencias mínimas para quedar a mano (en céntimos).
export function settleCents(bal) {
  const debtors = [];
  const creditors = [];
  for (const [name, v] of bal) {
    if (v < 0) debtors.push({ name, v: -v });
    else if (v > 0) creditors.push({ name, v });
  }
  debtors.sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
  creditors.sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
  const out = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].v, creditors[j].v);
    if (pay > 0) out.push({ from: debtors[i].name, to: creditors[j].name, cents: pay });
    debtors[i].v -= pay;
    creditors[j].v -= pay;
    if (!debtors[i].v) i++;
    if (!creditors[j].v) j++;
  }
  return out;
}

// Liquidación proporcional: cada deudor paga a cada acreedor en proporción a lo que a este se le debe,
// así cada deuda (p. ej. las entradas de uno) se reparte entre todos los que deben. Deja todo a cero.
export function settleProporcionalCents(bal) {
  const debtors = [];
  const creditors = [];
  for (const [name, v] of bal) {
    if (v < 0) debtors.push({ name, v: -v });
    else if (v > 0) creditors.push({ name, v });
  }
  debtors.sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
  creditors.sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
  const falta = new Map(creditors.map((c) => [c.name, c.v]));
  const out = [];
  debtors.forEach((d, i) => {
    let parts;
    if (i === debtors.length - 1) {
      // el último ajusta los céntimos: paga exactamente lo que falta por cobrar
      parts = new Map(creditors.map((c) => [c.name, Math.min(falta.get(c.name), d.v)]));
      let rest = d.v - [...parts.values()].reduce((x, y) => x + y, 0);
      for (const c of creditors) {
        if (rest <= 0) break;
        const room = falta.get(c.name) - parts.get(c.name);
        const add = Math.min(room, rest);
        parts.set(c.name, parts.get(c.name) + add);
        rest -= add;
      }
    } else {
      parts = distribute(d.v, creditors.map((c) => ({ name: c.name, w: falta.get(c.name) })));
    }
    for (const c of creditors) {
      const cents = Math.min(parts.get(c.name) || 0, falta.get(c.name));
      if (cents > 0) {
        out.push({ from: d.name, to: c.name, cents });
        falta.set(c.name, falta.get(c.name) - cents);
      }
    }
  });
  return out;
}

// Lo que le corresponde pagar a una persona (sin reembolsos), en céntimos.
export function myShareCents(items, person, opts = {}) {
  const everyone = opts.everyone || [];
  let total = 0;
  for (const g of items) {
    if (g.tipo === 'reembolso') continue;
    const amt = amountInBase(g, opts);
    const s = sharesOf(g, amt, everyone).get(person) || 0;
    total += g.tipo === 'ingreso' ? -s : s;
  }
  return total;
}

// Suma de gastos del grupo (sin reembolsos; los ingresos restan).
export function groupTotalCents(items, opts = {}) {
  let t = 0;
  for (const g of items) {
    if (g.tipo === 'reembolso') continue;
    const c = toCents(amountInBase(g, opts));
    t += g.tipo === 'ingreso' ? -c : c;
  }
  return t;
}

// Comprueba un reparto por importes: la suma debe coincidir con el total.
export function validateSplit(monto, reparto, participantes) {
  if (!participantes || !participantes.length) return 'Elige al menos una persona en «Para quién»';
  if (reparto && reparto.modo === 'importes') {
    const sum = participantes.reduce((s, p) => s + toCents((reparto.valores || {})[p]), 0);
    if (sum !== toCents(monto)) return 'Los importes suman ' + (sum / 100).toFixed(2) + ' y el total es ' + (toCents(monto) / 100).toFixed(2);
  }
  if (reparto && reparto.modo === 'partes') {
    const any = participantes.some((p) => Number((reparto.valores || {})[p]) > 0);
    if (!any) return 'Indica cuántas partes paga cada persona';
  }
  return null;
}
