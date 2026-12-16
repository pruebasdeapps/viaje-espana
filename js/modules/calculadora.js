// Calculadora rápida con conversión euros ↔ soles (y otras monedas del viaje).
import { h, icon, openSheet, exitOverlay } from '../ui.js';
import { all as settingsAll } from '../settings.js';
import { penRate, refreshFx } from '../fx.js';

let lastCur = 'EUR';

function ratesNow() {
  const s = settingsAll();
  const r = { ...(s.rates || {}) };
  const fx = penRate();
  if (fx && fx.rate) r.PEN = fx.rate * (r.EUR || 1);
  if (!r.PEN) r.PEN = 4;
  return r;
}

const SYMBOL = { EUR: '€', PEN: 'S/', USD: 'US$', GBP: '£', COP: 'COP' };
const fmt = (n, cur) => {
  const v = new Intl.NumberFormat(cur === 'PEN' ? 'es-PE' : 'es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return cur === 'PEN' ? 'S/ ' + v : v + ' ' + (SYMBOL[cur] || cur);
};

// Evalúa la expresión de forma segura (solo números y + − × ÷).
function evaluate(expr) {
  const tokens = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/\d+(?:[.,]\d*)?|[+\-*/]/g);
  if (!tokens) return 0;
  const nums = [];
  const ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const apply = () => {
    const b = nums.pop();
    const a = nums.pop() ?? 0;
    const o = ops.pop();
    nums.push(o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : b === 0 ? NaN : a / b);
  };
  let expectNum = true;
  for (const t of tokens) {
    if (/^\d/.test(t)) {
      nums.push(Number(t.replace(',', '.')));
      expectNum = false;
    } else {
      if (expectNum) continue;
      while (ops.length && prec[ops[ops.length - 1]] >= prec[t]) apply();
      ops.push(t);
      expectNum = true;
    }
  }
  if (expectNum && ops.length) ops.pop();
  while (ops.length) apply();
  const v = nums.pop();
  return Number.isFinite(v) ? v : NaN;
}

export function openCalc() {
  refreshFx();
  let expr = '';
  let cur = lastCur;
  const rates = ratesNow();
  const curs = ['EUR', 'PEN', ...Object.keys(rates).filter((c) => c !== 'EUR' && c !== 'PEN')];

  const display = h('div', { class: 'calc__expr' });
  const total = h('div', { class: 'calc__total' });
  const results = h('div', { class: 'calc__results' });
  const curBox = h('div', { class: 'tabs tabs--small' });
  const fxInfo = h('div', { class: 'calc__fx' });

  const paint = () => {
    const v = evaluate(expr || '0');
    display.textContent = expr || '0';
    total.textContent = Number.isFinite(v) ? fmt(v, cur) : '—';
    curBox.replaceChildren(
      ...curs.slice(0, 4).map((c) =>
        h('button', { type: 'button', class: 'tabs__btn' + (c === cur ? ' tabs__btn--on' : ''), onClick: () => { cur = lastCur = c; paint(); } }, (SYMBOL[c] || '') + ' ' + c)
      )
    );
    results.replaceChildren(
      ...curs
        .filter((c) => c !== cur)
        .slice(0, 3)
        .map((c) => {
          const conv = Number.isFinite(v) ? (v / (rates[cur] || 1)) * (rates[c] || 1) : NaN;
          return h('div', { class: 'calc__res' + (c === 'PEN' || c === 'EUR' ? ' calc__res--main' : '') }, h('small', {}, c === 'PEN' ? 'Soles' : c === 'EUR' ? 'Euros' : c), h('b', {}, Number.isFinite(conv) ? fmt(conv, c) : '—'));
        })
    );
    const fx = penRate();
    fxInfo.textContent = fx ? '1 € = ' + fx.rate.toFixed(3) + ' soles · ' + (fx.oficial ? 'BCRP' : 'referencial') + ' (' + fx.fecha + ')' : 'Tipo de cambio aproximado: se actualizará al tener conexión';
  };

  const press = (k) => {
    navigator.vibrate && navigator.vibrate(4);
    if (k === 'C') expr = '';
    else if (k === '⌫') expr = expr.slice(0, -1);
    else if (k === '=') {
      const v = evaluate(expr);
      expr = Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
    } else if ('+−×÷'.includes(k)) {
      if (!expr) return;
      if ('+−×÷'.includes(expr.slice(-1))) expr = expr.slice(0, -1);
      expr += k;
    } else if (k === ',') {
      const last = expr.split(/[+−×÷]/).pop();
      if (!last.includes('.')) expr += last ? '.' : '0.';
    } else expr += k;
    paint();
  };

  const keys = ['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '0', '00', ','];
  const pad = h(
    'div',
    { class: 'calc__pad' },
    ...keys.map((k) =>
      h(
        'button',
        { type: 'button', class: 'calc__key' + ('+−×÷'.includes(k) ? ' calc__key--op' : '') + (k === '=' ? ' calc__key--eq' : '') + (k === 'C' || k === '⌫' ? ' calc__key--fn' : '') + (k === '0' ? ' calc__key--zero' : ''), onClick: () => press(k) },
        k === ',' ? ',' : k
      )
    )
  );

  const onKey = (e) => {
    const map = { '*': '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Backspace: '⌫', Escape: null, '.': ',', ',': ',' };
    if (/^\d$/.test(e.key)) press(e.key);
    else if (map[e.key]) {
      e.preventDefault();
      press(map[e.key]);
    }
  };
  document.addEventListener('keydown', onKey);

  const apuntar = h(
    'button',
    {
      class: 'btn btn--primary btn--block',
      type: 'button',
      onClick: async () => {
        const v = evaluate(expr);
        exitOverlay(sheet._overlay);
        const { create } = await import('./gastos.js');
        setTimeout(() => create({ monto: Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : '', moneda: cur }), 250);
      },
    },
    icon('euro', { size: 18, strokeWidth: 2 }),
    'Apuntar como gasto'
  );

  const body = h('div', { class: 'calc' }, curBox, h('div', { class: 'calc__screen' }, display, total), results, fxInfo, pad, apuntar);
  const sheet = openSheet({ title: 'Calculadora', body, leading: h('button', { class: 'nav-btn', type: 'button', onClick: () => exitOverlay(sheet._overlay) }, 'Cerrar') });
  const obs = new MutationObserver(() => {
    if (!sheet.isConnected) {
      document.removeEventListener('keydown', onKey);
      obs.disconnect();
    }
  });
  obs.observe(document.body, { childList: true });
  paint();
}
