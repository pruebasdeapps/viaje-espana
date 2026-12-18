// Informe PDF de gastos del viaje (se genera en el móvil, sin servidor).
import { h, toast, fmtDate, todayISO } from '../ui.js';
import { list as storeList } from '../store.js';
import { get as getSetting, all as settingsAll } from '../settings.js';
import { amountInBase, balancesCents, settleCents, settleProporcionalCents, sharesOf, groupTotalCents, myShareCents, participantsOf, TIPOS } from '../split.js';
import { isAdmin } from '../profiles.js';
import { penRate } from '../fx.js';

const VENDOR = new URL('../../vendor/', import.meta.url).href;
const ACCENT = [47, 91, 255];

// Informe completo (todos los gastos): solo el administrador y Claudia. El resto recibe el suyo, con lo que le toca a cada uno.
export async function downloadExpenseReport({ completo = false } = {}) {
  const yo = getSetting('currentPerson') || '';
  const full = completo && (isAdmin() || yo === 'Claudia');
  if (!full && !yo) return toast('Primero elige quién eres en Configuración', 'error');
  toast('Preparando el informe…');
  let lib;
  try {
    lib = await import(VENDOR + 'jspdf.min.mjs');
  } catch (e) {
    console.error(e);
    return toast('No se pudo cargar el generador de PDF', 'error');
  }
  const { jsPDF, autoTable } = lib;
  const s = settingsAll();
  const base = s.currency || 'EUR';
  const rates = s.rates || {};
  const todos = storeList('gastos');
  const everyone = [...new Set([...(s.people || []), ...todos.flatMap((g) => [g.pagado_por, ...(g.participantes || [])])].filter(Boolean))];
  const opts = { everyone, base, rates };
  const items = full ? todos : todos.filter((g) => g.pagado_por === yo || participantsOf(g, everyone).includes(yo) || sharesOf(g, amountInBase(g, opts), everyone).has(yo));
  const fx = penRate();
  const nf = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n) => nf.format(n) + (base === 'EUR' ? ' €' : ' ' + base);
  const soles = (n) => {
    if (!fx) return '—';
    const v = n * fx.rate;
    return (v < -0.004 ? '−' : '') + 'S/ ' + new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(v));
  };
  const baseOf = (g) => amountInBase(g, opts);
  // En el informe personal cada importe es la parte de esa persona.
  const valor = (g) => (full ? baseOf(g) : myShareCents([g], yo, opts) / 100);
  const quienes = full ? everyone : [yo];

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  let y = M;

  // Portada / cabecera
  doc.setFillColor(...ACCENT);
  doc.rect(0, 0, W, 110, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(getSetting('tripName') || 'Brújula', M, 52);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  const fechas = items.map((g) => g.fecha).filter(Boolean).sort();
  const rango = fechas.length ? fmtDate(fechas[0]) + ' – ' + fmtDate(fechas[fechas.length - 1]) : '';
  doc.text((full ? 'Informe de gastos compartidos' : 'Informe de gastos de ' + yo) + (rango ? ' · ' + rango : ''), M, 74);
  doc.text('Generado el ' + new Date().toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' }) + (full ? ' · ' + everyone.length + ' participantes' : ' · solo tus gastos'), M, 92);
  y = 140;
  doc.setTextColor(16, 24, 40);

  const totalCents = full ? groupTotalCents(items, opts) : myShareCents(items, yo, opts);
  const gastosSolo = items.filter((g) => g.tipo !== 'reembolso');
  const dias = new Set(gastosSolo.map((g) => g.fecha).filter(Boolean)).size;

  // Tarjetas de resumen
  const cards = [
    [full ? 'Total gastado' : 'Mi gasto', money(totalCents / 100)],
    ['En soles (aprox.)', soles(totalCents / 100)],
    ['Movimientos', String(items.length)],
    ['Media por día', dias ? money(totalCents / 100 / dias) : '—'],
  ];
  const cw = (W - 2 * M - 30) / 4;
  cards.forEach(([l, v], i) => {
    const x = M + i * (cw + 10);
    doc.setFillColor(244, 245, 248);
    doc.roundedRect(x, y, cw, 58, 8, 8, 'F');
    doc.setFontSize(9);
    doc.setTextColor(102, 112, 133);
    doc.text(l, x + 10, y + 20);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(16, 24, 40);
    doc.text(v, x + 10, y + 42, { maxWidth: cw - 16 });
    doc.setFont('helvetica', 'normal');
  });
  y += 76;
  if (fx) {
    doc.setFontSize(9);
    doc.setTextColor(102, 112, 133);
    doc.text('Tipo de cambio usado para soles: 1 € = ' + fx.rate.toFixed(3) + ' S/ (' + (fx.oficial ? 'BCRP, ' : 'referencial, ') + fx.fecha + '). Los importes en otras monedas usan el tipo guardado en cada gasto.', M, y, { maxWidth: W - 2 * M });
    y += 22;
  }

  const head = { fillColor: ACCENT, textColor: 255, fontStyle: 'bold' };
  const table = (title, columns, body, extra = {}) => {
    if (y > 700) {
      doc.addPage();
      y = M;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(16, 24, 40);
    doc.text(title, M, y + 6);
    doc.setFont('helvetica', 'normal');
    autoTable(doc, {
      startY: y + 14,
      head: [columns],
      body,
      margin: { left: M, right: M },
      styles: { fontSize: 9, cellPadding: 5, textColor: [16, 24, 40], lineColor: [226, 229, 235], lineWidth: 0.5 },
      headStyles: head,
      alternateRowStyles: { fillColor: [248, 249, 251] },
      ...extra,
    });
    y = doc.lastAutoTable.finalY + 26;
  };

  // Por persona
  const bal = balancesCents(todos, opts); // el saldo siempre cuenta todos los gastos
  const paid = new Map(everyone.map((p) => [p, 0]));
  const share = new Map(everyone.map((p) => [p, 0]));
  for (const g of items) {
    if (g.tipo === 'reembolso') continue;
    const amt = baseOf(g);
    const sign = g.tipo === 'ingreso' ? -1 : 1;
    if (g.pagado_por) paid.set(g.pagado_por, (paid.get(g.pagado_por) || 0) + sign * amt);
    for (const [p, c] of sharesOf(g, amt, everyone)) share.set(p, (share.get(p) || 0) + (sign * c) / 100);
  }
  table(
    full ? 'Resumen por persona' : 'Mi resumen',
    ['Persona', 'Ha pagado', 'Le corresponde', 'Saldo', 'Saldo en soles'],
    quienes.map((p) => {
      const b = (bal.get(p) || 0) / 100;
      return [p, money(paid.get(p) || 0), money(share.get(p) || 0), (b > 0 ? '+' : '') + money(b), soles(b)];
    }),
    {
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right', fontStyle: 'bold' }, 4: { halign: 'right' } },
      didParseCell: (d) => {
        if (d.section === 'body' && d.column.index === 3) {
          const v = (bal.get(quienes[d.row.index]) || 0) / 100;
          d.cell.styles.textColor = v > 0.004 ? [18, 183, 106] : v < -0.004 ? [240, 68, 56] : [102, 112, 133];
        }
      },
    }
  );

  // Liquidación
  const transfers = settleProporcionalCents(bal).filter((t) => full || t.from === yo || t.to === yo);
  table(
    'Cómo saldar cuentas',
    ['Quién paga', 'A quién', 'Importe', 'En soles'],
    transfers.length ? transfers.map((t) => [t.from, t.to, money(t.cents / 100), soles(t.cents / 100)]) : [['Todo cuadra: nadie debe nada', '', '', '']],
    { columnStyles: { 2: { halign: 'right', fontStyle: 'bold' }, 3: { halign: 'right' } } }
  );

  // Por categoría
  const porCat = new Map();
  for (const g of gastosSolo) {
    if (g.tipo === 'ingreso') continue;
    porCat.set(g.categoria || 'Otros', (porCat.get(g.categoria || 'Otros') || 0) + valor(g));
  }
  const catTotal = [...porCat.values()].reduce((a, b) => a + b, 0) || 1;
  table(
    'Gastos por categoría',
    ['Categoría', 'Importe', '%', 'En soles'],
    [...porCat.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, money(v), Math.round((v / catTotal) * 100) + '%', soles(v)]),
    { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } } }
  );

  // Por día
  const porDia = new Map();
  for (const g of gastosSolo) porDia.set(g.fecha || 'Sin fecha', (porDia.get(g.fecha || 'Sin fecha') || 0) + (g.tipo === 'ingreso' ? -1 : 1) * valor(g));
  table(
    'Gastos por día',
    ['Día', 'Importe', 'En soles'],
    [...porDia.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([f, v]) => [f === 'Sin fecha' ? f : fmtDate(f), money(v), soles(v)]),
    { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } } }
  );

  // Todos los movimientos
  const sorted = [...items].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.created_at || '').localeCompare(b.created_at || ''));
  table(
    'Detalle de movimientos',
    ['Fecha', 'Concepto', 'Tipo', 'Pagó', 'Para', 'Importe', full ? base : 'Mi parte'],
    sorted.map((g) => {
      const parts = g.participantes && g.participantes.length ? g.participantes : everyone;
      const modo = g.reparto && g.reparto.modo && g.reparto.modo !== 'iguales' ? ' (' + g.reparto.modo + ')' : '';
      return [
        g.fecha ? fmtDate(g.fecha) : '—',
        g.descripcion || '—',
        g.tipo && g.tipo !== 'gasto' ? TIPOS[g.tipo] : g.categoria || 'Gasto',
        g.pagado_por || '—',
        (parts.length === everyone.length ? 'Todos' : parts.join(', ')) + modo,
        nf.format(Number(g.monto) || 0) + ' ' + (g.moneda || base),
        nf.format(valor(g)),
      ];
    }),
    { styles: { fontSize: 8, cellPadding: 4 }, columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' } } }
  );

  // Pie de página con número de página
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150, 155, 165);
    doc.text((getSetting('tripName') || 'Viaje') + ' · Informe de gastos', M, doc.internal.pageSize.getHeight() - 20);
    doc.text('Página ' + i + ' de ' + pages, W - M, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
  }

  const blob = doc.output('blob');
  const name = (full ? 'gastos-viaje-' : 'mis-gastos-viaje-') + todayISO() + '.pdf';
  const file = new File([blob], name, { type: 'application/pdf' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: full ? 'Informe de gastos del viaje' : 'Mis gastos del viaje' });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Informe descargado', 'success');
  return blob;
}
