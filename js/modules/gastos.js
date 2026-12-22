// Gastos compartidos con reparto por persona: Gastos · Saldos · Resumen
import { grupoPlegable, abrirGrupo } from '../plegable.js';
import { h, icon, toast, fmtMoney, fmtDate, todayISO, addDaysISO, localISO, attachContextMenu, openSheet, exitOverlay, confirmDialog, actionSheet, avatar, avatarColor } from '../ui.js';
import { list as storeList, save, remove } from '../store.js';
import { all as settingsAll, get as getSetting } from '../settings.js';
import { section, row, list, empty, chips } from './common.js';
import { penNote } from '../fx.js';
import { pickImage, storeReceipt, receiptBlob, deleteReceipt, isPending } from '../media.js';
import { openImage } from '../docviewer.js';
import { elegirJustificante, subirJustificante, quitarArchivoJustificante, abrirJustificante } from '../justificantes.js';
import { uid } from '../ui.js';
import { budgetCard, myBudget, openBudgetForm } from './presupuesto.js';
import { downloadExpenseReport } from './informe.js';
import { isAdmin } from '../profiles.js';
import { amountInBase, balancesCents, settleCents, settleProporcionalCents, sharesOf, myShareCents, groupTotalCents, validateSplit, participantsOf as splitParticipants, TIPOS } from '../split.js';

export const meta = { key: 'gastos', label: 'Gastos', icon: 'euro' };

const CATEGORIAS_DEFAULT = ['Transporte', 'Alojamiento', 'Comida', 'Entradas', 'Compras', 'Salud', 'Otros'];
const METODOS_DEFAULT = ['Efectivo', 'Tarjeta', 'Bizum', 'Otro'];
// Cada categoría tiene su icono de línea (mismo estilo que el resto de la app).
const ICONO_CAT = {
  Transporte: 'coche',
  Alojamiento: 'casa',
  Comida: 'cubiertos',
  Entradas: 'entrada',
  Compras: 'bolsa',
  Salud: 'salud',
  Otros: 'etiqueta',
  reembolso: 'reembolso',
  ingreso: 'ingreso',
};
const catIcon = (k, size = 18) => icon(ICONO_CAT[k] || 'etiqueta', { size });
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
const catColor = (k, i = 0) => CAT_COLOR[k] || EXTRA_COLORS[i % EXTRA_COLORS.length];
const emojiFor = (g) => icon(g.tipo === 'reembolso' ? 'reembolso' : g.tipo === 'ingreso' ? 'ingreso' : ICONO_CAT[g.categoria] || 'recibo', { size: 22 });

const baseCurrency = () => settingsAll().currency;
const rates = () => settingsAll().rates;
const people = () => getSetting('people') || [];
const categorias = () => getSetting('gastoCategories') || CATEGORIAS_DEFAULT;
const metodos = () => getSetting('metodos') || METODOS_DEFAULT;
const me = () => getSetting('currentPerson') || '';
const money = (cents) => fmtMoney(cents / 100, baseCurrency());
const opts = () => ({ everyone: everyone(storeList('gastos')), base: baseCurrency(), rates: rates() });

// Solo el administrador y Claudia (quien lleva las cuentas) ven todos los gastos; el resto, solo los suyos.
// Claudia tiene dos vistas: «Mis gastos» (por defecto) y «Gastos de todos», para no confundir cuentas ajenas con las suyas.
let vistaClaudia = 'mias';
const esClaudia = () => !isAdmin() && me() === 'Claudia';
export function veTodosLosGastos() {
  if (isAdmin()) return true;
  return me() === 'Claudia' && vistaClaudia === 'todos';
}
export function gastosVisibles(items) {
  if (veTodosLosGastos()) return items;
  const m = me();
  if (!m) return [];
  const all = everyone(items);
  return items.filter((g) => g.pagado_por === m || (g.participantes || []).includes(m) || splitParticipants(g, all).includes(m));
}

function everyone(items) {
  const set = new Set(people());
  for (const g of items) {
    if (g.pagado_por) set.add(g.pagado_por);
    if (Array.isArray(g.participantes)) g.participantes.forEach((p) => set.add(p));
  }
  return [...set].filter(Boolean);
}

// ---------- API usada por otros módulos ----------
export function baseOf(g) {
  return amountInBase(g, { base: baseCurrency(), rates: rates() });
}
export function toBase(monto, moneda) {
  return amountInBase({ monto, moneda }, { base: baseCurrency(), rates: rates() });
}
export function participantsOf(g, all) {
  return splitParticipants(g, all || people());
}
export function paidByPerson(items) {
  return everyone(items).map((p) => ({
    label: p,
    value: items.filter((g) => g.tipo !== 'reembolso' && g.tipo !== 'ingreso' && g.pagado_por === p).reduce((s, g) => s + baseOf(g), 0),
  }));
}
export function computeBalances(items) {
  const bal = balancesCents(items, { everyone: everyone(items), base: baseCurrency(), rates: rates() });
  return new Map([...bal].map(([k, v]) => [k, v / 100]));
}
export function settle(balances) {
  const cents = new Map([...balances].map(([k, v]) => [k, Math.round(v * 100)]));
  return settleProporcionalCents(cents).map((t) => ({ from: t.from, to: t.to, amount: t.cents / 100 }));
}
export function groupTotal(items) {
  return groupTotalCents(items, { base: baseCurrency(), rates: rates() }) / 100;
}

// ---------- Formulario con reparto por persona ----------
function expenseForm(item = {}) {
  const isEdit = !!item.id;
  const all = everyone(storeList('gastos'));
  const state = {
    tipo: item.tipo || 'gasto',
    descripcion: item.descripcion || '',
    monto: item.monto ?? '',
    moneda: item.moneda || baseCurrency(),
    pagado_por: item.pagado_por || me() || all[0] || '',
    fecha: item.fecha || todayISO(),
    categoria: item.categoria || '',
    metodo: item.metodo || '',
    nota: item.nota || '',
    participantes: Array.isArray(item.participantes) && item.participantes.length ? [...item.participantes] : [...all],
    modo: (item.reparto && item.reparto.modo) || 'iguales',
    valores: { ...((item.reparto && item.reparto.valores) || {}) },
  };
  if (state.tipo === 'reembolso' && !item.participantes) state.participantes = [];
  const gastoId = item.id || uid();
  let recibo = item.recibo || null;
  let reciboOriginal = item.recibo || null;
  let just = item.justificante ? { justificante: item.justificante, justificante_nombre: item.justificante_nombre, justificante_tipo: item.justificante_tipo } : null;
  const justOriginal = item.justificante || null;

  let overlay;
  const close = () => exitOverlay(overlay);
  const body = h('div', { class: 'xform' });

  const amountInput = h('input', { class: 'xform__amount', type: 'number', inputmode: 'decimal', step: 'any', placeholder: '0,00', value: state.monto });
  const currencySel = h('select', { class: 'xform__cur' }, ...Object.keys(rates()).map((c) => h('option', { value: c, selected: c === state.moneda }, c)));
  const titleInput = h('input', { class: 'xform__title', type: 'text', placeholder: 'Ej.: Cena en Botín', value: state.descripcion, maxlength: 80 });
  const splitBox = h('div', { class: 'split' });
  const conv = h('div', { class: 'xform__conv' });
  const rateInput = h('input', { class: 'xform__rate', type: 'number', inputmode: 'decimal', step: 'any', min: '0' });
  const rateRow = h('label', { class: 'xform__raterow' }, h('span', {}, '1 ' + baseCurrency() + ' ='), rateInput, h('span', { class: 'xform__ratecur' }));
  const rateFor = (c) => {
    if (isEdit && item.moneda === c && Number(item.tasa) > 0 && item.base === baseCurrency()) return Number(item.tasa);
    const r = rates();
    return Math.round(((Number(r[c]) || 1) / (Number(r[baseCurrency()]) || 1)) * 10000) / 10000;
  };
  rateInput.value = rateFor(state.moneda);

  const amountCents = () => Math.round((Number(amountInput.value) || 0) * 100);
  const baseAmount = () => {
    const c = currencySel.value;
    const m = Number(amountInput.value) || 0;
    if (c === baseCurrency()) return m;
    const r = Number(rateInput.value) || rateFor(c);
    return m / r;
  };
  const updateConv = () => {
    const c = currencySel.value;
    const foreign = c !== baseCurrency();
    rateRow.style.display = foreign ? '' : 'none';
    rateRow.querySelector('.xform__ratecur').textContent = c;
    conv.textContent = foreign && amountInput.value ? '≈ ' + fmtMoney(baseAmount(), baseCurrency()) : '';
  };

  const seg = (options, value, onPick, cls = '') =>
    h(
      'div',
      { class: 'tabs ' + cls },
      ...options.map(([v, l]) => h('button', { type: 'button', class: 'tabs__btn' + (v === value ? ' tabs__btn--on' : ''), onClick: () => onPick(v) }, l))
    );

  // Quién pagó: una fila con la persona marcada; al tocarla se despliega la lista para cambiarla.
  const personPicker = (value, onPick) => {
    const lista = h(
      'div',
      { class: 'ppick' },
      ...all.map((p) =>
        h('button', { type: 'button', class: 'ppick__item' + (p === value ? ' ppick__item--on' : ''), 'aria-pressed': String(p === value), onClick: () => onPick(p) }, avatar(p, 'sm'), h('span', {}, p), p === value ? icon('check', { size: 14, strokeWidth: 3 }) : null)
      )
    );
    const det = h(
      'details',
      { class: 'ppick-sel' },
      h('summary', { class: 'ppick-sel__head' }, value ? avatar(value, 'sm') : null, h('b', {}, value ? value + (value === me() ? ' (yo)' : '') : 'Elige quién pagó'), h('small', {}, 'Cambiar'), icon('chevron', { size: 16, strokeWidth: 2.4 })),
      lista
    );
    if (!value) det.open = true;
    return det;
  };

  const renderSplit = () => {
    const isTransfer = state.tipo === 'reembolso';
    const total = amountCents();
    const g = { participantes: state.participantes, reparto: { modo: state.modo, valores: state.valores } };
    const shares = state.participantes.length ? sharesOf(g, total / 100, all) : new Map();
    const rows = all
      .filter((p) => !(isTransfer && p === state.pagado_por))
      .map((p) => {
        const on = state.participantes.includes(p);
        const share = shares.get(p) || 0;
        const input =
          !isTransfer && on && state.modo !== 'iguales'
            ? h('input', {
                class: 'split__val',
                type: 'number',
                inputmode: 'decimal',
                step: state.modo === 'partes' ? '1' : 'any',
                min: '0',
                value: state.valores[p] ?? (state.modo === 'partes' ? 1 : ''),
                placeholder: state.modo === 'partes' ? '1' : '0,00',
                onClick: (e) => e.stopPropagation(),
                onInput: (e) => {
                  state.valores[p] = e.target.value === '' ? '' : Number(e.target.value);
                  refreshAmounts();
                },
              })
            : null;
        return h(
          'div',
          {
            class: 'split__row' + (on ? ' split__row--on' : ''),
            role: 'checkbox',
            'aria-checked': on ? 'true' : 'false',
            tabindex: '0',
            onClick: () => {
              if (isTransfer) state.participantes = [p];
              else if (on) state.participantes = state.participantes.filter((x) => x !== p);
              else state.participantes = [...state.participantes, p];
              renderSplit();
            },
          },
          h('span', { class: 'split__check' }, on ? icon('check', { size: 14, strokeWidth: 3.2 }) : null),
          avatar(p, 'sm'),
          h('span', { class: 'split__name' }, p + (p === me() ? ' (yo)' : '')),
          input,
          h('span', { class: 'split__amt', dataset: { name: p } }, on && total ? fmtMoney(share / 100, currencySel.value) : '')
        );
      });
    splitBox.replaceChildren(
      h(
        'div',
        { class: 'split__head' },
        h('strong', {}, isTransfer ? 'Para' : 'Para quién'),
        !isTransfer
          ? h(
              'button',
              {
                type: 'button',
                class: 'link-btn',
                onClick: () => {
                  state.participantes = state.participantes.length === all.length ? [] : [...all];
                  renderSplit();
                },
              },
              state.participantes.length === all.length ? 'Ninguno' : 'Todos'
            )
          : null
      ),
      !isTransfer
        ? seg(
            [
              ['iguales', 'A partes iguales'],
              ['partes', 'Por partes'],
              ['importes', 'Por importes'],
            ],
            state.modo,
            (v) => {
              state.modo = v;
              renderSplit();
            },
            'tabs--small'
          )
        : null,
      h('div', { class: 'split__list' }, ...rows),
      state.modo === 'importes' && !isTransfer ? h('div', { class: 'split__hint', id: 'split-hint' }) : null
    );
    refreshAmounts();
  };

  const refreshAmounts = () => {
    const total = amountCents();
    const g = { participantes: state.participantes, reparto: { modo: state.modo, valores: state.valores } };
    const shares = state.participantes.length ? sharesOf(g, total / 100, all) : new Map();
    splitBox.querySelectorAll('.split__amt').forEach((el) => {
      const n = el.dataset.name;
      el.textContent = state.participantes.includes(n) && total ? fmtMoney((shares.get(n) || 0) / 100, currencySel.value) : '';
    });
    const hint = splitBox.querySelector('#split-hint');
    if (hint) {
      const sum = state.participantes.reduce((s, p) => s + Math.round((Number(state.valores[p]) || 0) * 100), 0);
      const diff = total - sum;
      hint.textContent = diff === 0 ? '✓ Los importes cuadran' : (diff > 0 ? 'Faltan ' : 'Sobran ') + fmtMoney(Math.abs(diff) / 100, currencySel.value);
      hint.className = 'split__hint' + (diff === 0 ? ' split__hint--ok' : ' split__hint--bad');
    }
  };

  const payerBox = h('div', {});
  const tipoBox = h('div', {});
  const catBox = h('div', {});
  const renderTop = () => {
    // Sin pestañas: un gasto es un gasto. El reembolso nace en Saldos; la devolución recibida (ingreso) se pide aparte al crear.
    const etiqueta = state.tipo === 'reembolso' ? 'Reembolso' : state.tipo === 'ingreso' ? 'Devolución recibida' : null;
    tipoBox.replaceChildren(
      ...(etiqueta ? [h('div', { class: 'xform__tipo' }, icon(state.tipo === 'ingreso' ? 'ingreso' : 'reembolso', { size: 18, strokeWidth: 2 }), h('b', {}, etiqueta))] : []),
      ...(!isEdit && state.tipo === 'gasto'
        ? [h('button', { class: 'link-btn xform__alt', type: 'button', onClick: () => { state.tipo = 'ingreso'; state.participantes = [...all]; renderTop(); renderSplit(); } }, 'Registrar una devolución recibida')]
        : []),
      ...(!isEdit && state.tipo === 'ingreso'
        ? [h('button', { class: 'link-btn xform__alt', type: 'button', onClick: () => { state.tipo = 'gasto'; renderTop(); renderSplit(); } }, 'Es un gasto normal')]
        : [])
    );
    payerBox.replaceChildren(
      h('div', { class: 'xform__label' }, state.tipo === 'ingreso' ? 'Recibido por' : state.tipo === 'reembolso' ? 'De' : 'Pagado por'),
      personPicker(state.pagado_por, (p) => {
        state.pagado_por = p;
        if (state.tipo === 'reembolso') state.participantes = state.participantes.filter((x) => x !== p);
        renderTop();
        renderSplit();
      })
    );
    catBox.replaceChildren(
      ...(state.tipo === 'gasto'
        ? [
            h(
              'div',
              { class: 'emochips' },
              ...categorias().map((c) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'emochip' + (state.categoria === c ? ' emochip--on' : ''),
                    onClick: () => {
                      state.categoria = state.categoria === c ? '' : c;
                      renderTop();
                    },
                  },
                  h('span', { class: 'emochip__ic' }, catIcon(c, 16)),
                  c
                )
              )
            ),
          ]
        : [])
    );
    if (typeof catDet !== 'undefined') {
      catDet.hidden = state.tipo !== 'gasto';
      catVal.textContent = state.categoria || 'Sin elegir';
    }
  };

  const receiptBox = h('div', { class: 'receipt' });
  const paintReceipt = async () => {
    if (!recibo) {
      receiptBox.replaceChildren(
        h('div', { class: 'xform__label' }, 'Recibo'),
        h(
          'div',
          { class: 'receipt__btns' },
          h('button', { class: 'btn btn--small', type: 'button', onClick: () => addPhoto(false) }, icon('importar', { size: 17, strokeWidth: 2 }), 'Subir foto de la galería')
        )
      );
      return;
    }
    const img = h('img', { class: 'receipt__img', alt: 'Recibo' });
    receiptBox.replaceChildren(
      h('div', { class: 'xform__label' }, 'Recibo'),
      h(
        'div',
        { class: 'receipt__card' },
        h('button', { class: 'receipt__thumb', type: 'button', onClick: async () => openImage(await receiptBlob(recibo), { nombre: 'Recibo · ' + (titleInput.value || 'gasto') }) }, img),
        h('div', { class: 'receipt__info' }, h('b', {}, 'Foto adjunta'), h('small', {}, isPending(recibo) ? 'Se subirá al tener conexión' : 'Guardada en la nube y en este móvil')),
        h('button', { class: 'row__more', type: 'button', 'aria-label': 'Quitar foto', onClick: () => { recibo = null; paintReceipt(); } }, icon('cerrar', { size: 18, strokeWidth: 2.2 }))
      )
    );
    try {
      const b = await receiptBlob(recibo);
      img.src = URL.createObjectURL(b);
    } catch (_) {
      img.alt = 'Sin conexión';
    }
  };
  const addPhoto = async (camera) => {
    const file = await pickImage({ camera });
    if (!file) return;
    toast('Guardando foto…');
    try {
      const r = await storeReceipt(file, gastoId);
      recibo = r.path;
      toast(r.pending ? 'Foto guardada; se subirá al tener conexión' : 'Foto del recibo añadida', 'success');
      paintReceipt();
    } catch (e) {
      toast(e.message || 'No se pudo guardar la foto', 'error');
    }
  };
  paintReceipt();

  const justBox = h('div', { class: 'receipt' });
  const paintJust = () => {
    if (!just) {
      justBox.replaceChildren(
        h('div', { class: 'xform__label' }, 'Justificante de pago'),
        h('div', { class: 'receipt__btns' }, h('button', { class: 'btn btn--small', type: 'button', onClick: addJust }, icon('clip', { size: 17, strokeWidth: 2 }), 'Adjuntar PDF o foto'))
      );
      return;
    }
    justBox.replaceChildren(
      h('div', { class: 'xform__label' }, 'Justificante de pago'),
      h(
        'div',
        { class: 'receipt__card' },
        h('button', { class: 'receipt__thumb receipt__thumb--doc', type: 'button', 'aria-label': 'Ver justificante', onClick: () => abrirJustificante({ ...just, descripcion: titleInput.value }) }, icon('documentos', { size: 26, strokeWidth: 1.8 })),
        h('div', { class: 'receipt__info' }, h('b', {}, 'Justificante adjunto'), h('small', {}, just.justificante_nombre || '')),
        h('button', { class: 'btn btn--small', type: 'button', onClick: () => abrirJustificante({ ...just, descripcion: titleInput.value }) }, 'Ver'),
        h('button', { class: 'row__more', type: 'button', 'aria-label': 'Quitar justificante', onClick: () => { just = null; paintJust(); } }, icon('cerrar', { size: 18, strokeWidth: 2.2 }))
      )
    );
  };
  const addJust = async () => {
    const file = await elegirJustificante();
    if (!file) return;
    toast('Subiendo justificante…');
    try {
      just = await subirJustificante(file, gastoId);
      toast('Justificante adjuntado', 'success');
      paintJust();
    } catch (e) {
      toast(e.message || 'No se pudo subir', 'error');
    }
  };
  paintJust();

  const dateInput = h('input', { type: 'date', value: state.fecha });
  const horaInput = h('input', { type: 'time', value: item.hora || (item.id ? '' : new Date().toTimeString().slice(0, 5)) });
  const metodoBox = h('div', { class: 'emochips' });
  const pintarMetodos = () => {
    metodoBox.replaceChildren(
      ...metodos().map((m) =>
        h('button', { type: 'button', class: 'emochip' + (state.metodo === m ? ' emochip--on' : ''), 'aria-pressed': String(state.metodo === m), onClick: () => { state.metodo = state.metodo === m ? '' : m; pintarMetodos(); pintarResumenes(); } }, m)
      )
    );
  };
  const notaInput = h('textarea', { rows: 2, placeholder: 'Notas (opcional)' }, state.nota);

  // Cada dato opcional va en su propio desplegable, con su valor a la vista; solo «Para quién» queda siempre abierto.
  const opcion = (titulo, iconName, valEl, contenido, vacio = 'Sin indicar') => {
    const det = h(
      'details',
      { class: 'opt' },
      h('summary', { class: 'opt__head' }, h('span', { class: 'opt__ic' }, icon(iconName, { size: 18, strokeWidth: 2 })), h('b', {}, titulo), valEl, icon('chevron', { size: 16, strokeWidth: 2.4 })),
      h('div', { class: 'opt__body' }, contenido)
    );
    det.dataset.vacio = vacio;
    return det;
  };
  // Fecha y hora: una fila con el valor y «Cambiar»; el selector nativo del móvil va encima, transparente.
  const selectorNativo = (titulo, iconName, valEl, input) => {
    input.classList.add('opt__native');
    return h('div', { class: 'opt opt--pick' }, h('div', { class: 'opt__head' }, h('span', { class: 'opt__ic' }, icon(iconName, { size: 18, strokeWidth: 2 })), h('b', {}, titulo), valEl, h('span', { class: 'opt__chg' }, 'Cambiar')), input);
  };
  const fechaVal = h('small', { class: 'opt__val' });
  const horaVal = h('small', { class: 'opt__val' });
  const metodoVal = h('small', { class: 'opt__val' });
  const notaVal = h('small', { class: 'opt__val' });
  const catVal = h('small', { class: 'opt__val' });
  const catDet = h(
    'details',
    { class: 'opt' },
    h('summary', { class: 'opt__head' }, h('span', { class: 'opt__ic' }, icon('etiqueta', { size: 18, strokeWidth: 2 })), h('b', {}, 'Categoría'), catVal, icon('chevron', { size: 16, strokeWidth: 2.4 })),
    h('div', { class: 'opt__body' }, catBox)
  );
  const pintarResumenes = () => {
    fechaVal.textContent = dateInput.value ? fmtDate(dateInput.value) : 'Sin indicar';
    horaVal.textContent = horaInput.value || 'Sin indicar';
    metodoVal.textContent = state.metodo || 'Sin indicar';
    notaVal.textContent = notaInput.value.trim() ? notaInput.value.trim().slice(0, 24) : 'Opcional';
  };
  [dateInput, horaInput, notaInput].forEach((el) => el.addEventListener('input', pintarResumenes));
  pintarMetodos();
  pintarResumenes();
  catVal.textContent = state.categoria || 'Sin elegir';

  amountInput.addEventListener('input', () => {
    updateConv();
    refreshAmounts();
  });
  rateInput.addEventListener('input', updateConv);
  currencySel.addEventListener('change', () => {
    rateInput.value = rateFor(currencySel.value);
    updateConv();
    refreshAmounts();
  });

  const submit = async () => {
    const monto = Number(amountInput.value);
    const descripcion = titleInput.value.trim() || (state.tipo === 'reembolso' ? 'Reembolso' : '');
    if (!monto || monto <= 0) return toast('Escribe el importe', 'error'), amountInput.focus();
    if (!descripcion) return toast('Ponle un título', 'error'), titleInput.focus();
    if (!state.pagado_por) return toast('Elige quién pagó', 'error');
    const reparto = state.modo === 'iguales' ? null : { modo: state.modo, valores: Object.fromEntries(state.participantes.map((p) => [p, Number(state.valores[p]) || (state.modo === 'partes' ? 1 : 0)])) };
    const err = validateSplit(monto, reparto, state.participantes);
    if (err) return toast(err, 'error');
    const moneda = currencySel.value;
    if (reciboOriginal && reciboOriginal !== recibo) deleteReceipt(reciboOriginal);
    reciboOriginal = recibo;
    if (justOriginal && (!just || just.justificante !== justOriginal)) quitarArchivoJustificante(justOriginal);
    const data = {
      ...(isEdit ? item : {}),
      id: gastoId,
      recibo,
      justificante: just ? just.justificante : null,
      justificante_nombre: just ? just.justificante_nombre : null,
      justificante_tipo: just ? just.justificante_tipo : null,
      tipo: state.tipo,
      descripcion,
      monto,
      moneda,
      base: baseCurrency(),
      monto_base: Math.round(baseAmount() * 100) / 100,
      tasa: moneda === baseCurrency() ? 1 : Number(rateInput.value) || rateFor(moneda),
      pagado_por: state.pagado_por,
      participantes: [...state.participantes],
      reparto,
      fecha: dateInput.value || todayISO(),
      hora: horaInput.value || '',
      categoria: state.tipo === 'gasto' ? state.categoria || 'Otros' : '',
      metodo: state.metodo || '',
      nota: notaInput.value.trim(),
    };
    await save('gastos', data);
    toast(isEdit ? 'Guardado' : state.tipo === 'reembolso' ? 'Reembolso registrado' : 'Gasto añadido', 'success');
    close();
  };

  renderTop();
  body.append(
    tipoBox,
    h('div', { class: 'xform__money' }, amountInput, currencySel),
    conv,
    rateRow,
    titleInput,
    payerBox,
    splitBox,
    justBox,
    receiptBox,
    catDet,
    selectorNativo('Fecha', 'calendario', fechaVal, dateInput),
    selectorNativo('Hora', 'reloj', horaVal, horaInput),
    opcion('Método de pago', 'euro', metodoVal, metodoBox),
    opcion('Notas', 'notas', notaVal, notaInput, 'Opcional'),
    isEdit
      ? h(
          'button',
          {
            class: 'btn btn--danger-soft btn--block',
            type: 'button',
            onClick: async () => {
              if (await removeItem(item)) close();
            },
          },
          icon('papelera', { size: 18, strokeWidth: 2 }),
          'Eliminar'
        )
      : null,
    h('button', { class: 'btn btn--primary btn--block btn--lg', type: 'button', onClick: submit }, isEdit ? 'Guardar cambios' : 'Añadir')
  );
  renderSplit();
  updateConv();

  if (item._file) {
    (async () => {
      try {
        toast('Guardando foto…');
        const r = await storeReceipt(item._file, gastoId);
        recibo = r.path;
        paintReceipt();
      } catch (e) {
        toast(e.message || 'No se pudo guardar la foto', 'error');
      }
    })();
  }

  const sheet = openSheet({
    title: isEdit ? 'Editar' : 'Nuevo movimiento',
    body,
    leading: h('button', { class: 'nav-btn', type: 'button', onClick: () => close() }, 'Cancelar'),
    trailing: h('button', { class: 'nav-btn nav-btn--strong', type: 'button', onClick: submit }, 'Guardar'),
  });
  overlay = sheet._overlay;
  sheet.classList.add('sheet--tall');
  if (item._recibo) {
    setTimeout(() => receiptBox.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
  } else if (!isEdit) setTimeout(() => amountInput.focus(), 250);
}

export function create(pre) {
  expenseForm(pre && !(pre instanceof Event) && typeof pre === 'object' ? { ...pre, id: undefined } : {});
}

function edit(item) {
  expenseForm(item);
}

// Quitar un reembolso marcado por error: la deuda vuelve a aparecer en Saldos
async function quitarReembolso(g) {
  const quien = g.pagado_por + ' → ' + (g.participantes || []).join(', ');
  const ok = await confirmDialog('Se quitará el reembolso de ' + fmtMoney(g.monto, g.moneda || baseCurrency()) + ' (' + quien + '). La deuda volverá a aparecer en Saldos.', { title: 'Quitar reembolso', okText: 'Quitar reembolso' });
  if (!ok) return false;
  await remove(g.id);
  toast('Reembolso quitado: la deuda vuelve a Saldos', 'success');
  return true;
}

async function removeItem(g) {
  if (await confirmDialog('¿Eliminar «' + g.descripcion + '»?', { title: 'Eliminar' })) {
    if (g.recibo) deleteReceipt(g.recibo);
    if (g.justificante) quitarArchivoJustificante(g.justificante);
    await remove(g.id);
    toast('Eliminado', 'success');
    return true;
  }
  return false;
}

async function markPaid(t) {
  if (!(await confirmDialog(t.from + ' paga ' + money(t.cents) + ' a ' + t.to + '. ¿Marcar el reembolso como hecho? Quedará guardado en el historial.', { okText: 'Reembolso hecho', danger: false }))) return;
  await save('gastos', {
    tipo: 'reembolso',
    descripcion: 'Reembolso hecho',
    monto: t.cents / 100,
    moneda: baseCurrency(),
    base: baseCurrency(),
    monto_base: t.cents / 100,
    pagado_por: t.from,
    participantes: [t.to],
    fecha: todayISO(),
  });
  toast('Reembolso hecho: ya no aparece como deuda', 'success');
}

export function primaryAction() {
  return { icon: 'plus', label: 'Nuevo gasto', onClick: create };
}

// ---------- Vistas ----------
let tab = 'gastos';
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

function dayLabel(fecha) {
  const hoy = todayISO();
  if (fecha === hoy) return 'Hoy';
  if (fecha === addDaysISO(hoy, -1)) return 'Ayer';
  if (fecha === 'Sin fecha') return fecha;
  return fmtDate(fecha);
}

// A la derecha de «Mis gastos»: cuánto del presupuesto propio se ha usado.
function progresoCard(mine) {
  const b = myBudget();
  const lim = b ? Number(b.total) || 0 : 0;
  if (!lim || mine == null) {
    return h('button', { type: 'button', class: 'tc-summary__card tc-prog tc-prog--empty', onClick: () => openBudgetForm() }, h('small', {}, 'Presupuesto'), h('b', {}, 'Ponlo'));
  }
  const usado = mine / 100;
  const pct = Math.round((usado / lim) * 100);
  const nivel = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
  return h(
    'div',
    { class: 'tc-summary__card tc-prog tc-prog--' + nivel },
    h('small', {}, 'Presupuesto usado'),
    h('b', {}, pct + ' %'),
    h('div', { class: 'tc-prog__bar' }, h('span', { style: { width: Math.min(100, pct) + '%' } })),
    h('small', { class: 'tc-prog__foot' }, usado <= lim ? 'Queda ' + fmtMoney(lim - usado, baseCurrency()) : 'Te pasas ' + fmtMoney(usado - lim, baseCurrency()))
  );
}

function summaryCards(items) {
  const o = opts();
  const todos = storeList('gastos');
  const todo = veTodosLosGastos();
  const mine = me() ? myShareCents(items, me(), o) : null;
  const total = groupTotalCents(items, o);
  const bal = balancesCents(todos, o);
  const myBal = me() ? bal.get(me()) || 0 : null;
  // Al tocar «Debes / Te deben» se despliegan los reembolsos pendientes de esta persona.
  const mios = me() ? settleProporcionalCents(bal).filter((t) => t.from === me() || t.to === me()) : [];
  const panel = h(
    'div',
    { class: 'bal-panel', hidden: true },
    mios.length
      ? h(
          'div',
          { class: 'list' },
          ...mios.map((t) =>
            h(
              'div',
              { class: 'settle settle--me' },
              h(
                'div',
                { class: 'settle__who' },
                avatar(t.from, 'sm'),
                h('div', { class: 'settle__txt' }, ...(t.from === me() ? [h('span', {}, 'Debes a '), h('b', {}, t.to)] : t.to === me() ? [h('b', {}, t.from), h('span', {}, ' te debe')] : [h('b', {}, t.from), h('span', {}, ' debe a '), h('b', {}, t.to)])),
                h('strong', { class: 'settle__amt' }, money(t.cents))
              ),
              h('button', { class: 'btn btn--small', type: 'button', onClick: () => markPaid(t) }, 'Reembolso hecho')
            )
          )
        )
      : h('div', { class: 'allgood' }, h('b', {}, 'Estás al día'), h('small', {}, 'No tienes reembolsos pendientes.')),
    h('button', { class: 'link-btn', type: 'button', onClick: () => { tab = 'saldos'; refresh(); } }, 'Ver todos los saldos')
  );
  return h(
    'div',
    { class: 'tc-summary-wrap' },
    h(
    'div',
    { class: 'tc-summary' },
    h('div', { class: 'tc-summary__card' }, h('small', {}, mine != null ? 'Mis gastos' : 'Gastos'), h('b', {}, mine != null ? money(mine) : String(items.length))),
    todo ? h('div', { class: 'tc-summary__card' }, h('small', {}, 'Gastos totales'), h('b', {}, money(total))) : progresoCard(mine),
    myBal != null
      ? h(
          'button',
          { type: 'button', class: 'tc-summary__bal ' + (myBal > 0 ? 'pos' : myBal < 0 ? 'neg' : ''), 'aria-expanded': 'false', onClick: (e) => { const b = e.currentTarget; panel.hidden = !panel.hidden; b.setAttribute('aria-expanded', String(!panel.hidden)); b.classList.toggle('is-open', !panel.hidden); } },
          myBal === 0 ? 'Estás al día ✓' : myBal > 0 ? 'Te deben ' + money(myBal) : 'Debes ' + money(-myBal),
          icon('chevron', { size: 15, strokeWidth: 2.6 })
        )
      : null
    ),
    panel,
    todo ? penNote(total / 100) : penNote((mine || 0) / 100)
  );
}

function expenseRow(g) {
  const isT = g.tipo === 'reembolso';
  const foreign = g.moneda && g.moneda !== baseCurrency();
  const todos = everyone(storeList('gastos'));
  const meShare = me() && !isT ? sharesOf(g, baseOf(g), todos).get(me()) || 0 : 0;
  // Gasto compartido: lo importante es la parte de cada uno; el total queda como contexto.
  const part = isT || g.tipo === 'ingreso' ? [] : splitParticipants(g, todos);
  const compartido = part.length > 1;
  const miParte = compartido && meShare > 0 ? meShare : 0;
  const entre = compartido && !miParte ? 'Entre ' + (part.length > 3 ? part.length + ' personas' : part.join(', ')) : '';
  const sub = isT
    ? g.pagado_por + ' → ' + (g.participantes || []).join(', ')
    : (g.tipo === 'ingreso' ? 'Recibido por ' : 'Pagado por ') + (g.pagado_por === me() ? 'mí' : g.pagado_por || '—');
  const r = row({
    leading: h('span', { class: 'emo' + (isT ? ' emo--transfer' : '') }, emojiFor(g), g.recibo || g.justificante ? h('i', { class: 'emo__clip', title: g.justificante ? 'Con justificante' : 'Con recibo' }, icon('clip', { size: 11 })) : null),
    title: g.descripcion,
    sub,
    accessory: h(
      'span',
      { class: 'amount' + (isT ? ' amount--muted' : '') },
      h('b', {}, miParte ? money(miParte) : fmtMoney(g.monto, g.moneda || baseCurrency())),
      miParte ? h('small', {}, 'Es parte del gasto de ' + fmtMoney(g.monto, g.moneda || baseCurrency())) : entre ? h('small', {}, entre) : foreign ? h('small', {}, '≈ ' + fmtMoney(baseOf(g), baseCurrency())) : null
    ),
    onClick: () => edit(g),
  });
  attachContextMenu(r, () => [
    g.justificante ? { icon: 'documentos', label: 'Ver justificante de pago', onClick: () => abrirJustificante(g) } : null,
    !g.justificante && !isT
      ? {
          icon: 'clip',
          label: 'Adjuntar justificante',
          onClick: async () => {
            const file = await elegirJustificante();
            if (!file) return;
            toast('Subiendo justificante…');
            try {
              await save('gastos', { ...g, ...(await subirJustificante(file, g.id)) });
              toast('Justificante adjuntado', 'success');
            } catch (e) {
              toast(e.message || 'No se pudo subir', 'error');
            }
          },
        }
      : null,
    g.recibo
      ? {
          icon: 'camara',
          label: 'Ver recibo',
          onClick: async () => {
            try {
              openImage(await receiptBlob(g.recibo), { nombre: 'Recibo · ' + g.descripcion });
            } catch (e) {
              toast(e.message, 'error');
            }
          },
        }
      : null,
    { icon: 'lapiz', label: 'Editar', onClick: () => edit(g) },
    {
      icon: 'plus',
      label: 'Duplicar para hoy',
      onClick: async () => {
        const copy = { ...g, fecha: todayISO(), hora: new Date().toTimeString().slice(0, 5) };
        delete copy.id;
        delete copy.created_at;
        delete copy.created_by;
        delete copy.recibo;
        delete copy.justificante;
        delete copy.justificante_nombre;
        delete copy.justificante_tipo;
        await save('gastos', copy);
        toast('Duplicado', 'success');
      },
    },
    { icon: 'papelera', label: isT ? 'Quitar reembolso' : 'Eliminar', danger: true, onClick: () => (isT ? quitarReembolso(g) : removeItem(g)) },
  ], { button: false });
  return r;
}

// Lunes de la semana de una fecha ISO (las semanas van siempre de lunes a domingo).
function lunesDe(iso) {
  const d = new Date(iso + 'T12:00:00');
  const dia = (d.getDay() + 6) % 7; // 0 = lunes
  return addDaysISO(iso, -dia);
}
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function tituloSemana(lunes) {
  const dom = addDaysISO(lunes, 6);
  const [, m1, d1] = lunes.split('-').map(Number);
  const [, m2, d2] = dom.split('-').map(Number);
  return 'Semana del ' + d1 + (m1 !== m2 ? ' ' + MES_CORTO[m1 - 1] : '') + ' al ' + d2 + ' ' + MES_CORTO[m2 - 1];
}

function gastosView(all) {
  const frag = h('div', {});
  const semanas = new Map();
  const sinFecha = [];
  for (const g of all) {
    if (!g.fecha) { sinFecha.push(g); continue; }
    const k = lunesDe(g.fecha);
    if (!semanas.has(k)) semanas.set(k, []);
    semanas.get(k).push(g);
  }
  const total = (gs) => gs.filter((g) => g.tipo !== 'reembolso').reduce((s, g) => s + (g.tipo === 'ingreso' ? -1 : 1) * baseOf(g), 0);
  const orden = (a, b) => ((b.fecha || '') + (b.hora || '')).localeCompare((a.fecha || '') + (a.hora || ''));
  for (const [lunes, gs] of [...semanas.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    gs.sort(orden);
    // Dentro de la semana, cada día con su encabezado, del más reciente al más antiguo.
    const hijos = [];
    let dia = null;
    let filas = [];
    const cerrar = () => { if (dia) hijos.push(h('div', { class: 'day-title gas-dia' }, h('span', {}, dayLabel(dia)), h('small', {}, fmtMoney(total(filas), baseCurrency()))), list(...filas.map(expenseRow))); };
    for (const g of gs) {
      if (g.fecha !== dia) { cerrar(); dia = g.fecha; filas = []; }
      filas.push(g);
    }
    cerrar();
    frag.append(grupoPlegable({ clave: 'gsem:' + lunes, titulo: tituloSemana(lunes), iconName: 'calendario', extra: fmtMoney(total(gs), baseCurrency()), cuenta: gs.length, hijos }));
  }
  if (sinFecha.length) frag.append(grupoPlegable({ clave: 'gsem:sin', titulo: 'Sin fecha', iconName: 'calendario', extra: fmtMoney(total(sinFecha), baseCurrency()), cuenta: sinFecha.length, hijos: [list(...sinFecha.map(expenseRow))] }));
  return frag;
}

// Cada bloque de Saldos y Resumen es un grupo plegable (cerrado al abrir).
const ICONO_SEC = { 'Saldos de cada persona': 'euro', '¿Cómo saldar cuentas?': 'euro', 'Reembolsos hechos': 'euro', 'Por categoría': 'checklist', 'Quién ha pagado más': 'persona', 'Gasto total por persona': 'persona', 'Por día': 'calendario' };
function secPleg(titulo, contenido) {
  return grupoPlegable({ clave: 'gsec:' + titulo, titulo, iconName: ICONO_SEC[titulo] || 'euro', hijos: [contenido] });
}

let saldoMarcado = false;
function saldosView(items) {
  const frag = h('div', {});
  const o = opts();
  const bal = balancesCents(storeList('gastos'), o); // el saldo se calcula con todos los gastos
  const todo = veTodosLosGastos();
  const max = Math.max(1, ...[...bal.values()].map((v) => Math.abs(v)));
  let sorted = [...bal.entries()].sort((a, b) => b[1] - a[1]);
  if (!todo) sorted = [[me(), bal.get(me()) || 0]];
  else sorted.sort((a, b) => (b[0] === me()) - (a[0] === me()));
  // Cada persona ya ve lo que debe o le deben en la tarjeta de arriba; solo Claudia y el administrador ven los saldos de todos.
  if (todo) {
  // Al entrar, el saldo de cada persona se abre y se marca con un destello (una sola vez por visita).
  const destello = !saldoMarcado;
  if (destello) {
    saldoMarcado = true;
    abrirGrupo('gsec:Saldos de cada persona');
  }
  frag.append(
    secPleg(
      'Saldos de cada persona',
      h(
        'div',
        { class: 'list balances' },
        ...sorted.map(([name, v]) => {
          const pct = Math.max(v ? 4 : 0, Math.round((Math.abs(v) / max) * 100));
          const side = v > 0 ? 'pos' : v < 0 ? 'neg' : 'zero';
          return h(
            'div',
            { class: 'bal2 bal2--' + side + (name === me() ? ' bal2--me' : '') + (destello && name === me() ? ' bal2--pulse' : '') },
            h(
              'div',
              { class: 'bal2__top' },
              h('span', { class: 'bal2__name' }, avatar(name, 'xs'), name + (name === me() ? ' (yo)' : '')),
              h('span', { class: 'bal2__amt' }, v > 0 ? '+' + money(v) : v < 0 ? '−' + money(-v) : '0,00 €')
            ),
            h(
              'div',
              { class: 'bal2__track' },
              h('div', { class: 'bal2__half bal2__half--neg' }, v < 0 ? h('span', { style: { width: pct + '%' } }) : null),
              h('div', { class: 'bal2__half bal2__half--pos' }, v > 0 ? h('span', { style: { width: pct + '%' } }) : null)
            ),
            h('small', { class: 'bal2__sub' }, v > 0 ? 'Le devuelven' : v < 0 ? 'Debe' : 'En paz')
          );
        })
      )
    )
  );
  // Solo las deudas en las que participa cada persona (el administrador y Claudia ven todas).
  const transfers = settleProporcionalCents(bal).filter((t) => todo || t.from === me() || t.to === me());
  frag.append(
    secPleg(
      '¿Cómo saldar cuentas?',
      transfers.length
        ? h(
            'div',
            { class: 'list' },
            ...transfers.map((t) =>
              h(
                'div',
                { class: 'settle' + (t.from === me() || t.to === me() ? ' settle--me' : '') },
                h(
                  'div',
                  { class: 'settle__who' },
                  avatar(t.from, 'sm'),
                  h('div', { class: 'settle__txt' }, ...(t.from === me() ? [h('span', {}, 'Debes a '), h('b', {}, t.to)] : t.to === me() ? [h('b', {}, t.from), h('span', {}, ' te debe')] : [h('b', {}, t.from), h('span', {}, ' debe a '), h('b', {}, t.to)])),
                  h('strong', { class: 'settle__amt' }, money(t.cents))
                ),
                h('button', { class: 'btn btn--small btn--outline', type: 'button', onClick: () => markPaid(t) }, 'Reembolso hecho')
              )
            )
          )
        : h('div', { class: 'allgood' }, h('span', { class: 'allgood__ic' }, icon('check2', { size: 26 })), h('b', {}, '¡Todo cuadra!'), h('small', {}, 'Nadie debe nada a nadie.')),
      transfers.length ? 'Propuesta con el menor número de pagos. Al marcar «Reembolso hecho» la deuda desaparece y el pago queda guardado abajo.' : null
    )
  );
  }
  const hechos = items.filter((g) => g.tipo === 'reembolso').sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  if (hechos.length) {
    frag.append(
      secPleg(
        'Reembolsos hechos',
        h(
          'div',
          { class: 'list' },
          ...hechos.map((g) =>
            row({
              leading: h('span', { class: 'emo emo--transfer' }, icon('check2', { size: 22 })),
              title: g.pagado_por + ' pagó a ' + (g.participantes || []).join(', '),
              sub: 'Reembolso hecho · ' + (g.fecha || ''),
              accessory: h(
                'span',
                { class: 'amount amount--muted' },
                h('b', {}, fmtMoney(g.monto, g.moneda || baseCurrency())),
                h('button', { class: 'btn btn--small btn--outline undo-btn', type: 'button', 'aria-label': 'Quitar este reembolso', onClick: (e) => { e.stopPropagation(); quitarReembolso(g); } }, 'Quitar')
              ),
              onClick: () => edit(g),
            })
          )
        )
      )
    );
  }
  if (!frag.children.length) frag.append(h('div', { class: 'allgood' }, h('b', {}, 'Sin reembolsos hechos'), h('small', {}, 'Lo que debes o te deben está en la tarjeta de arriba.')));
  return frag;
}

function resumenView(items) {
  const frag = h('div', {});
  const todo = veTodosLosGastos();
  const todos = storeList('gastos');
  frag.append(
    h(
      'button',
      { class: 'report-btn', type: 'button', onClick: () => downloadExpenseReport({ completo: todo }) },
      h('span', { class: 'report-btn__ic' }, icon('documentos', { size: 22, strokeWidth: 2 })),
      h('span', { class: 'report-btn__txt' }, h('b', {}, todo ? 'Descargar informe PDF' : 'Descargar mi informe PDF'), h('small', {}, todo ? 'Totales, saldos, cómo saldar cuentas, categorías, días y todos los movimientos' : 'Tus gastos, lo que te toca de cada uno, tu saldo y a quién pagas o te pagan')),
      icon('importar', { size: 20, strokeWidth: 2 })
    )
  );
  const gastos = items.filter((g) => g.tipo !== 'reembolso');
  // Quien no ve todo, solo ve lo suyo: su parte de cada gasto.
  const oo = opts();
  const valor = (g) => (todo ? baseOf(g) : myShareCents([g], me(), oo) / 100);
  const total = gastos.reduce((s, g) => s + (g.tipo === 'ingreso' ? -1 : 1) * valor(g), 0);
  const porTipo = new Map();
  for (const g of gastos) {
    if (g.tipo === 'ingreso') continue;
    const k = g.categoria || 'Otros';
    porTipo.set(k, (porTipo.get(k) || 0) + valor(g));
  }
  const tipos = [...porTipo.entries()].sort((a, b) => b[1] - a[1]);
  const sumTipos = tipos.reduce((s, [, v]) => s + v, 0);
  // Por categoría: barras con el porcentaje (más claras que un donut y sin textos encima del gráfico)
  const maxTipo = Math.max(0.01, ...tipos.map(([, v]) => v));
  frag.append(
    secPleg(
      'Por categoría',
      h(
        'div',
        { class: 'list' },
        h('div', { class: 'bar-item__total' }, h('span', {}, 'Total'), h('b', {}, fmtMoney(total, baseCurrency()))),
        ...tipos.map(([k, v], i) =>
          h(
            'button',
            { class: 'bar-item bar-item--sep bar-item--tap', type: 'button', 'aria-label': 'Ver los pagos de ' + k, onClick: () => detalleCategoria(k, gastos.filter((g) => g.tipo !== 'ingreso' && (g.categoria || 'Otros') === k), todo) },
            h('div', { class: 'bar-item__top' }, h('span', { class: 'bar-item__label' }, catIcon(k, 16), k), h('span', { class: 'bar-item__val' }, fmtMoney(v, baseCurrency()), icon('chevron', { size: 14, strokeWidth: 2.4 }))),
            h('div', { class: 'bar' }, h('span', { style: { width: Math.round((v / maxTipo) * 100) + '%', background: catColor(k, i) } })),
            h('small', { class: 'bar-item__sub' }, (sumTipos ? Math.round((v / sumTipos) * 100) : 0) + ' % del gasto')
          )
        )
      )
    )
  );
  if (todo) {
    const paid = paidByPerson(items).filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
    const maxPaid = Math.max(0.01, ...paid.map((p) => p.value));
    frag.append(
      secPleg(
        'Quién ha pagado más',
        h(
          'div',
          { class: 'list' },
          ...paid.map((p, i) =>
            h(
              'div',
              { class: 'bar-item' + (i ? ' bar-item--sep' : '') },
              h('div', { class: 'bar-item__top' }, h('span', { class: 'bar-item__label' }, avatar(p.label, 'xs'), p.label), h('span', { class: 'bar-item__val' }, fmtMoney(p.value, baseCurrency()))),
              h('div', { class: 'bar' }, h('span', { style: { width: Math.round((p.value / maxPaid) * 100) + '%', background: 'var(--c-' + avatarColor(p.label) + ')' } }))
            )
          )
        )
      )
    );
  }
  const pd = gastoPorDia(gastos, total, everyone(items), todo ? null : me());
  if (pd) frag.append(secPleg('Por día', pd));
  return frag;
}

// Curva suave por los puntos (Catmull-Rom → Bézier), sin bajar de la línea base
function smoothPath(pts, yBase) {
  if (pts.length < 2) return '';
  const f = (n) => n.toFixed(1);
  let d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1y = Math.min(yBase, p1[1] + (p2[1] - p0[1]) / 6);
    const c2y = Math.min(yBase, p2[1] - (p3[1] - p1[1]) / 6);
    d += ' C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(c1y) + ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(c2y) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
  }
  return d;
}

let _gid = 0;
// Ventana con los pagos de una categoría y lo que le toca a cada persona.
// Administrador y Claudia ven a todos; el resto, solo su parte.
function detalleCategoria(cat, gs, todo) {
  const eur = (c) => fmtMoney(c / 100, baseCurrency());
  const ev = everyone(storeList('gastos'));
  const yo = me();
  const acum = new Map();
  const filas = [...gs]
    .sort((a, b) => ((b.fecha || '') + (b.hora || '')).localeCompare((a.fecha || '') + (a.hora || '')))
    .map((g) => {
      const partes = sharesOf(g, baseOf(g), ev);
      for (const [p, c] of partes) acum.set(p, (acum.get(p) || 0) + c);
      const mostrar = [...partes.entries()].filter(([p]) => todo || p === yo);
      return h(
        'div',
        { class: 'catdet__pago' },
        h('div', { class: 'catdet__cab' }, h('b', {}, g.descripcion || cat), todo ? h('span', {}, fmtMoney(baseOf(g), baseCurrency())) : null),
        h('small', { class: 'catdet__meta' }, [g.fecha ? fmtDate(g.fecha) : null, g.pagado_por ? 'Pagó ' + g.pagado_por : null].filter(Boolean).join(' · ')),
        h('div', { class: 'catdet__partes' }, ...mostrar.map(([p, c]) => h('span', { class: 'catdet__parte' + (p === yo ? ' catdet__parte--yo' : '') }, avatar(p, 'sm'), h('span', {}, todo ? p : 'Tu parte'), h('b', {}, eur(c)))))
      );
    });
  const resumen = [...acum.entries()].filter(([p]) => todo || p === yo).sort((a, b) => b[1] - a[1]);
  // Lo que he pagado yo de mi bolsillo en esta categoría.
  const pagadosPorMi = gs.filter((g) => g.pagado_por === yo);
  const totalPagado = pagadosPorMi.reduce((s, g) => s + baseOf(g), 0);
  const yoPague = h(
    'div',
    { class: 'catdet__yo' },
    h('div', { class: 'catdet__yotit' }, h('span', {}, 'Yo he pagado en ' + cat.toLowerCase() + ':'), h('b', {}, fmtMoney(totalPagado, baseCurrency()))),
    pagadosPorMi.length
      ? h('div', { class: 'catdet__yolista' }, ...pagadosPorMi.map((g) => h('div', { class: 'catdet__fila' }, h('span', {}, g.descripcion || cat), h('b', {}, fmtMoney(baseOf(g), baseCurrency())))))
      : h('small', { class: 'catdet__meta' }, 'No has pagado nada en esta categoría.')
  );
  const body = h(
    'div',
    { class: 'catdet' },
    yoPague,
    h('div', { class: 'section__header' }, todo ? 'Lo que le toca a cada persona' : 'Lo que te toca a ti'),
    h('div', { class: 'list catdet__resumen' }, ...resumen.map(([p, c]) => h('div', { class: 'catdet__fila' }, avatar(p, 'sm'), h('span', {}, p + (p === yo ? ' (yo)' : '')), h('b', {}, eur(c))))),
    h('div', { class: 'section__header' }, gs.length + (gs.length === 1 ? ' pago' : ' pagos')),
    ...filas
  );
  const sh = openSheet({ title: cat, body, trailing: h('button', { class: 'nav-btn nav-btn--strong', type: 'button', onClick: () => exitOverlay(sh._overlay) }, 'Cerrar') });
}

// Gráfico de líneas (SVG). keys: columnas del eje X; series: [{ name, color, map: Map(clave -> importe) }]
function linePlot(keys, labels, series, maxD, hoyKey, titleFn) {
  const W = 350, H = 160, top = 24, bot = 6, left = 30;
  const n = keys.length;
  const solo = series.length === 1;
  const x = (k) => left + ((k + 0.5) / n) * (W - left);
  const y = (v) => top + (H - top - bot) * (1 - Math.max(0, v) / maxD);
  const y0 = y(0);
  const corto = (v) => (v >= 1000 ? (v / 1000).toFixed(1).replace('.0', '') + 'k' : String(Math.round(v)));
  let svg = '<svg class="wline__svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gráfico de gasto">';
  const gid = 'wg' + ++_gid;
  if (solo) svg += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + series[0].color + '" stop-opacity="0.35"/><stop offset="1" stop-color="' + series[0].color + '" stop-opacity="0"/></linearGradient></defs>';
  for (const f of [0, 0.5, 1]) {
    const yy = y(maxD * f).toFixed(1);
    svg += '<line class="wline__grid' + (f === 0 ? ' wline__grid--base' : '') + '" x1="' + left + '" x2="' + W + '" y1="' + yy + '" y2="' + yy + '"/>';
    svg += '<text class="wline__ytx" x="0" y="' + (Number(yy) + 3.5) + '">' + corto(maxD * f) + '</text>';
  }
  series.forEach((s) => {
    const pts = keys.map((kk, k) => [x(k), y(s.map.get(kk) || 0)]);
    const linea = smoothPath(pts, y0);
    if (solo) svg += '<path d="' + linea + ' L' + pts[n - 1][0].toFixed(1) + ' ' + y0.toFixed(1) + ' L' + pts[0][0].toFixed(1) + ' ' + y0.toFixed(1) + ' Z" fill="url(#' + gid + ')" stroke="none"/>';
    svg += '<path class="wline__path" style="stroke:' + s.color + '" d="' + linea + '"/>';
    let ultimaX = -99;
    keys.forEach((kk, k) => {
      const v = s.map.get(kk);
      if (v == null || v <= 0) return;
      svg += '<circle class="wline__pt" style="fill:' + s.color + '" cx="' + pts[k][0].toFixed(1) + '" cy="' + pts[k][1].toFixed(1) + '" r="' + (solo ? 4.5 : 3.8) + '"/>';
      // Etiqueta del valor: sin chocar con la anterior ni salirse por arriba.
      if (solo && pts[k][0] - ultimaX >= 30) {
        ultimaX = pts[k][0];
        const yy = pts[k][1] - 9 < 11 ? pts[k][1] + 18 : pts[k][1] - 9;
        svg += '<text class="wline__val" x="' + pts[k][0].toFixed(1) + '" y="' + yy.toFixed(1) + '" text-anchor="middle">' + corto(v) + '</text>';
      }
    });
  });
  svg += '</svg>';
  const box = h('div', { class: 'wline__box' });
  box.innerHTML = svg;
  return h(
    'div',
    { class: 'wline' },
    box,
    h(
      'div',
      { class: 'wline__days' + (n > 7 ? ' wline__days--dense' : '') },
      h('span', { class: 'wline__pad' }),
      ...keys.map((kk, k) =>
        h('div', { class: 'wline__day' + (kk === hoyKey ? ' wline__day--hoy' : ''), title: titleFn(kk, series) }, ...labels(kk, k).map((t, i) => h('small', { class: i ? 'wdots__n' : '' }, t)))
      )
    )
  );
}

// Una sola tarjeta: gasto por día (semanas) o por hora (un día), con chips para ver a todos o a cada persona
function gastoPorDia(gastos, total, all, yo) {
  const base = baseCurrency();
  const hoy = todayISO();
  const horaDe = (g) => {
    const m = /^(\d{1,2}):/.exec(g.hora || '');
    if (m) return Number(m[1]);
    if (g.created_at) {
      const d = new Date(g.created_at);
      if (!isNaN(d) && localISO(d) === g.fecha) return d.getHours();
    }
    return null;
  };
  const mk = (key, name, color) => ({ key, name, color, dia: new Map(), hora: new Map() });
  const add = (s, fecha, h, v) => {
    s.dia.set(fecha, (s.dia.get(fecha) || 0) + v);
    if (h == null) return;
    if (!s.hora.has(fecha)) s.hora.set(fecha, new Map());
    const m = s.hora.get(fecha);
    m.set(String(h), (m.get(String(h)) || 0) + v);
  };
  const todos = mk('todos', 'Todos', 'var(--accent)');
  const personas = new Map();
  let sinHora = 0;
  for (const g of gastos) {
    if (!g.fecha) continue;
    const sg = g.tipo === 'ingreso' ? -1 : 1;
    const hr = horaDe(g);
    if (hr == null) sinHora++;
    add(todos, g.fecha, hr, sg * baseOf(g));
    for (const [n, cents] of sharesOf(g, baseOf(g), all)) {
      if (!personas.has(n)) personas.set(n, mk(n, n, 'var(--c-' + avatarColor(n) + ')'));
      add(personas.get(n), g.fecha, hr, (sg * cents) / 100);
    }
  }
  const mio = yo ? personas.get(yo) || mk(yo, yo, 'var(--accent)') : null;
  if (!(mio || todos).dia.size) return null;
  if (mio) total = [...mio.dia.values()].reduce((a, v) => a + v, 0);
  const series = mio ? [mio] : [todos, ...personas.values()];
  const activos = new Set([mio ? mio.key : 'todos']);
  const fechas = [...(mio || todos).dia.keys()].sort();
  const monday = (iso) => addDaysISO(iso, -((new Date(iso + 'T12:00:00').getDay() + 6) % 7));
  const semanas = [];
  for (let m = monday(fechas[0]); m <= monday(fechas[fechas.length - 1]); m = addDaysISO(m, 7)) semanas.push(m);
  const diasConGasto = fechas.filter((f) => (mio || todos).hora.has(f));
  let modo = 'dia';
  const paginas = () => (modo === 'dia' ? semanas : diasConGasto);
  const inicio = () => {
    const p = paginas();
    const i = modo === 'dia' ? p.indexOf(monday(hoy)) : p.indexOf(hoy);
    return i < 0 ? p.length - 1 : i;
  };
  let cur = inicio();
  const nomD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const horas = Array.from({ length: 24 }, (_, i) => String(i));
  const sel = () => series.filter((s) => activos.has(s.key));
  const mapaDe = (s, pag) => (modo === 'dia' ? s.dia : s.hora.get(pag) || new Map());
  const sumPag = (pag, ss) => {
    if (modo === 'dia') return Array.from({ length: 7 }, (_, k) => addDaysISO(pag, k)).reduce((a, f) => a + ss.reduce((b, s) => b + Math.max(0, s.dia.get(f) || 0), 0), 0);
    return ss.reduce((b, s) => b + Math.max(0, s.dia.get(pag) || 0), 0);
  };

  const track = h('div', { class: 'wdots__track-wrap' });
  const head = h('div', { class: 'wk__head' });
  const chips = h('div', { class: 'wk__chips' });
  // Quién se ve en la gráfica: una fila con la selección; al tocarla se despliegan los nombres.
  const selTxt = h('b', {}, 'Todos');
  const chipsDet = h(
    'details',
    { class: 'ppick-sel wk__sel' },
    h('summary', { class: 'ppick-sel__head' }, h('span', { class: 'opt__ic' }, icon('personas', { size: 18, strokeWidth: 2 })), selTxt, h('small', {}, 'Cambiar'), icon('chevron', { size: 16, strokeWidth: 2.4 })),
    chips
  );
  const modos = h('div', { class: 'wk__modo', role: 'group', 'aria-label': 'Ver por' });
  const pager = h('div', { class: 'wdots__pager' });
  const foot = h('div', { class: 'wk__foot muted small' });
  const prev = h('button', { class: 'wk__nav', type: 'button', 'aria-label': 'Anterior', onClick: () => go(cur - 1) }, icon('chevronL', { size: 20, strokeWidth: 2.2 }));
  const next = h('button', { class: 'wk__nav', type: 'button', 'aria-label': 'Siguiente', onClick: () => go(cur + 1) }, icon('chevron', { size: 20, strokeWidth: 2.2 }));

  function paintHead() {
    const p = paginas();
    const pag = p[cur];
    const ss = sel();
    const lbl = modo === 'dia' ? fmtDate(pag) + ' – ' + fmtDate(addDaysISO(pag, 6)) : fmtDate(pag);
    const t = fmtMoney(sumPag(pag, ss), base);
    head.replaceChildren(prev, h('div', { class: 'wk__ttl' }, h('small', {}, lbl), h('b', {}, ss.length > 1 ? t + ' en total' : t)), next);
    prev.disabled = cur === 0;
    next.disabled = cur === p.length - 1;
    pager.replaceChildren(...(p.length > 7 ? [h('small', { class: 'wk__count' }, cur + 1 + ' / ' + p.length)] : p.map((_, i) => h('span', { class: 'wdots__dot' + (i === cur ? ' wdots__dot--on' : '') }))));
  }
  function paintSlides() {
    const p = paginas();
    const ss = sel();
    const maxD = Math.max(0.01, ...p.flatMap((pag) => ss.flatMap((s) => (modo === 'dia' ? [...s.dia.values()] : [...(s.hora.get(pag) || new Map()).values()]))));
    track.replaceChildren(
      ...p.map((pag) => {
        const ser = ss.map((s) => ({ name: s.name, color: s.color, map: mapaDe(s, pag) }));
        const plot =
          modo === 'dia'
            ? linePlot(Array.from({ length: 7 }, (_, k) => addDaysISO(pag, k)), (f, k) => [nomD[k], String(Number(f.slice(8, 10)))], ser, maxD, hoy, (f, sr) => fmtDate(f) + ': ' + sr.map((x) => x.name + ' ' + fmtMoney(x.map.get(f) || 0, base)).join(' · '))
            : linePlot(horas, (hh, k) => [k % 3 === 0 ? hh + 'h' : ''], ser, maxD, '', (hh, sr) => hh + ':00 · ' + sr.map((x) => x.name + ' ' + fmtMoney(x.map.get(hh) || 0, base)).join(' · '));
        return h('div', { class: 'wdots__slide' }, plot);
      })
    );
    track.scrollLeft = cur * track.clientWidth;
    const dias = Math.max(1, (mio || todos).dia.size);
    foot.textContent =
      modo === 'hora'
        ? sinHora ? sinHora + ' gasto' + (sinHora > 1 ? 's' : '') + ' sin hora no salen aquí' : 'Gasto por hora del día'
        : ss.length === 1 && (mio || ss[0].key === 'todos') ? 'Media: ' + fmtMoney(total / dias, base) + ' por día' : 'Parte que le corresponde a cada persona';
  }
  function paintModos() {
    modos.replaceChildren(
      ...[['dia', 'Por día'], ['hora', 'Por hora']].map(([k, l]) =>
        h('button', { type: 'button', class: 'wk__seg' + (modo === k ? ' wk__seg--on' : ''), 'aria-pressed': String(modo === k), onClick: () => {
          if (modo === k) return;
          modo = k;
          cur = inicio();
          paintModos();
          paintHead();
          paintSlides();
        } }, l)
      )
    );
  }
  function paintChips() {
    selTxt.textContent = activos.has('todos') ? 'Todos' : series.filter((x) => activos.has(x.key)).map((x) => x.name).join(', ') || 'Todos';
    chips.replaceChildren(
      ...series.map((s) =>
        h(
          'button',
          {
            type: 'button',
            class: 'wk__chip' + (activos.has(s.key) ? ' wk__chip--on' : ''),
            'aria-pressed': String(activos.has(s.key)),
            style: '--chip:' + s.color,
            onClick: () => {
              if (activos.has(s.key)) {
                if (activos.size > 1) activos.delete(s.key);
              } else {
                if (s.key === 'todos') activos.clear();
                else activos.delete('todos');
                activos.add(s.key);
              }
              paintChips();
              paintHead();
              paintSlides();
            },
          },
          h('i', {}), s.name
        )
      )
    );
  }
  function go(i) {
    cur = Math.max(0, Math.min(paginas().length - 1, i));
    track.scrollTo({ left: cur * track.clientWidth, behavior: 'smooth' });
    paintHead();
  }
  track.addEventListener('scroll', () => {
    if (!track.clientWidth) return;
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== cur && i >= 0 && i < paginas().length) {
      cur = i;
      paintHead();
    }
  }, { passive: true });
  paintModos();
  paintChips();
  paintHead();
  paintSlides();
  requestAnimationFrame(() => {
    track.scrollLeft = cur * track.clientWidth;
  });
  // Si el gráfico está dentro de un grupo plegado, al abrirlo vuelve a colocarse en su semana.
  if (typeof ResizeObserver !== 'undefined') {
    let ancho = 0;
    new ResizeObserver(() => {
      if (track.clientWidth && track.clientWidth !== ancho) {
        ancho = track.clientWidth;
        track.scrollLeft = cur * ancho;
      }
    }).observe(track);
  }
  return h('div', { class: 'card wdots' }, mio ? null : chipsDet, head, track, h('div', { class: 'wk__bottom' }, foot, pager));
}

export function subtitle() {
  return ''; // ya se asume: la app está configurada para el grupo y el euro
}

export function render() {
  const items = gastosVisibles(storeList('gastos'));
  const frag = h('div', {});
  if (esClaudia())
    frag.append(
      h(
        'div',
        { class: 'tabs tabs--small vista-claudia' },
        ...[['mias', 'Mis gastos'], ['todos', 'Gastos de todos']].map(([k, l]) =>
          h('button', { type: 'button', class: 'tabs__btn' + (vistaClaudia === k ? ' tabs__btn--on' : ''), onClick: () => { vistaClaudia = k; refresh(); } }, l)
        )
      )
    );
  frag.append(summaryCards(items));
  const bc0 = budgetCard();
  // Con presupuesto puesto, va en un desplegable cerrado (dentro conserva el botón «Editar»).
  const bc = bc0 && !bc0.classList.contains('budget--empty') ? grupoPlegable({ clave: 'mi-presupuesto', titulo: 'Mi presupuesto', iconName: 'grafica', hijos: [bc0] }) : bc0;
  if (bc) {
    frag.append(bc);
    let ir = false;
    try { ir = sessionStorage.getItem('viaje.irPresupuesto') === '1'; sessionStorage.removeItem('viaje.irPresupuesto'); } catch (_) {}
    if (ir) {
      setTimeout(() => {
        if (!bc.isConnected) return;
        if (bc.tagName === 'DETAILS') bc.open = true;
        bc.scrollIntoView({ behavior: 'smooth', block: 'center' });
        bc.classList.add('resalte');
        setTimeout(() => bc.classList.remove('resalte'), 2200);
        setTimeout(() => location.hash.startsWith('#/gastos') && openBudgetForm(), 450);
      }, 250);
    }
  }
  frag.append(
    h(
      'div',
      { class: 'tabs tabs--main' },
      ...[
        ['gastos', 'Gastos'],
        ['saldos', 'Saldos'],
        ['resumen', 'Resumen'],
      ].map(([k, l]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'tabs__btn' + (tab === k ? ' tabs__btn--on' : ''),
            onClick: () => {
              tab = k;
              refresh();
            },
          },
          l
        )
      )
    )
  );
  if (!items.length) {
    frag.append(empty('euro', 'Aún no hay gastos. Añade el primero y la app calcula quién debe a quién.', 'Añadir gasto', create));
    return frag;
  }
  frag.append(tab === 'saldos' ? saldosView(items) : tab === 'resumen' ? resumenView(items) : gastosView(items));
  return frag;
}

// Para otros módulos
export { localISO };
