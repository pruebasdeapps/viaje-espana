// Animaciones del calendario: confeti con estrellas el día de salida y abrazo de los cinco el de regreso.
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lim = (v) => Math.max(0, Math.min(1, v));
const suave = (v) => { const x = lim(v); return x * x * (3 - 2 * x); };
const rebote = (v) => { const x = lim(v) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; };
const mezcla = (a, b, k) => a + (b - a) * k;

// ---- Confeti: estalla desde el elemento indicado, en una capa que no estorba al tocar.
const COLORES = ['#2f5bff', '#f04438', '#f5a524', '#12b76a', '#ec4899', '#8b5cf6', '#ffd23f'];
function estrella(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const q = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
}
export function estallarConfeti(origen) {
  if (sinMovimiento() || !origen || !origen.isConnected) return;
  const r = origen.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  const W = innerWidth;
  const H = innerHeight;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.className = 'confeti';
  cv.setAttribute('aria-hidden', 'true');
  cv.width = W * dpr;
  cv.height = H * dpr;
  document.body.append(cv);
  const ctx = cv.getContext('2d');
  const x0 = Math.min(W - 40, r.left + r.width / 2);
  const y0 = r.top + r.height / 2;
  const piezas = Array.from({ length: 120 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
    const v = 260 + Math.random() * 520;
    return { x: x0, y: y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: Math.random() * 6.3, vg: (Math.random() - 0.5) * 13, s: 5 + Math.random() * 6, c: COLORES[i % COLORES.length], t: i % 3, f: Math.random() * 6.3 };
  });
  const DURA = 3000;
  const t0 = performance.now();
  let antes = t0;
  const paso = (t) => {
    const dt = Math.min(0.034, Math.max(0, (t - antes) / 1000));
    antes = t;
    const e = t - t0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Destello del estallido
    if (e < 420) {
      ctx.globalAlpha = 1 - e / 420;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x0, y0, 10 + e * 0.28, 0, 6.3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1 - suave((e - DURA + 900) / 900);
    for (const p of piezas) {
      const roce = Math.exp(-1.9 * dt);
      p.vx *= roce;
      p.vy = p.vy * roce + 620 * dt;
      p.x += (p.vx + Math.sin(e / 260 + p.f) * 26) * dt;
      p.y += p.vy * dt;
      p.g += p.vg * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.g);
      ctx.fillStyle = p.c;
      if (p.t === 0) estrella(ctx, p.s);
      else if (p.t === 1) { ctx.scale(1, Math.cos(e / 130 + p.f)); ctx.fillRect(-p.s / 2, -p.s * 0.8, p.s, p.s * 1.6); }
      else { ctx.beginPath(); ctx.arc(0, 0, p.s * 0.42, 0, 6.3); ctx.fill(); }
      ctx.restore();
    }
    if (e < DURA) requestAnimationFrame(paso);
    else cv.remove();
  };
  requestAnimationFrame(paso);
}

// ---- Abrazo: cinco personas que se acercan, se rodean con los brazos y sobre ellas late un corazón.
const GENTE = [
  { x: -76, s: 0.97, ropa: '#12b76a', oscuro: '#0b8f52', piel: '#e9b48f', pelo: '#6a4a37', tipo: 'corto' },
  { x: -38, s: 0.93, ropa: '#ec4899', oscuro: '#c42d7a', piel: '#f2c6a4', pelo: '#7a4c30', tipo: 'largo' },
  { x: 0, s: 1.06, ropa: '#2f5bff', oscuro: '#1f42cc', piel: '#e6ae88', pelo: '#553d31', tipo: 'corto' },
  { x: 38, s: 0.94, ropa: '#f5a524', oscuro: '#cf8410', piel: '#f0c09c', pelo: '#5c4335', tipo: 'media' },
  { x: 76, s: 0.9, ropa: '#8b5cf6', oscuro: '#6d3fd6', piel: '#f4cdb0', pelo: '#9a6038', tipo: 'mono' },
];
const SUELO = 152;
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, at = {}, padre) => {
  const n = document.createElementNS(NS, tag);
  for (const k in at) n.setAttribute(k, at[k]);
  if (padre) padre.append(n);
  return n;
};
const CORAZON = 'M0 9C-3-1-20-3-20-15C-20-24-7-27 0-17C7-27 20-24 20-15C20-3 3-1 0 9Z';

function pelo(p, atras) {
  const c = `fill="${p.pelo}"`;
  if (atras) {
    if (p.tipo === 'largo') return `<path d="M-15-2C-17-20 17-20 15-2L16 19Q8 23 0 21Q-8 23-16 19Z" ${c}/>`;
    if (p.tipo === 'media') return `<path d="M-15-2C-17-20 17-20 15-2L15 10Q0 17-15 10Z" ${c}/>`;
    if (p.tipo === 'mono') return `<circle cx="0" cy="-17" r="6.5" ${c}/><path d="M-14 1C-16-19 16-19 14 1Z" ${c}/>`;
    return '';
  }
  if (p.tipo === 'corto') return `<path d="M-13.4-1C-16-18 15-20 13.4-1C12-6 9-8 5-8C-1-7-6-9-9-7C-12-6-12.5-4-13.4-1Z" ${c}/>`;
  if (p.tipo === 'media') return `<path d="M-13.6 2C-15-17 15-17 13.6 2C13-5 8-9 3-10C-3-6-11-6-13.6 2Z" ${c}/>`;
  return `<path d="M-13.6 2C-15-17 15-17 13.6 2C12-4 7-8 0-10C-7-8-12-4-13.6 2Z" ${c}/>`;
}

// `inicio()` devuelve cuándo empieza el abrazo (performance.now) o null mientras aún se teclea el mensaje.
// Así, si Inicio se redibuja, la animación continúa donde iba.
export function abrazo(inicio) {
  const svg = el('svg', { viewBox: '0 -14 320 176', class: 'abrazo', role: 'img', 'aria-label': 'Cinco personas se abrazan bajo un corazón que late' });
  const sombras = el('g', {}, svg);
  const halo = el('circle', { cx: 160, cy: 27, r: 20, fill: 'none', stroke: '#f04438', 'stroke-width': 2, opacity: 0 }, svg);
  const detras = el('g', { fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round' }, svg);
  const cuerpos = el('g', {}, svg);
  const delante = el('g', { fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round' }, svg);
  const manos = el('g', {}, svg);
  const chispas = el('g', { fill: '#ff6b8a' }, svg);
  const corazon = el('g', { opacity: 0 }, svg);
  el('path', { d: CORAZON, fill: '#f04438' }, corazon);
  el('path', { d: 'M-14-15C-14-19-10-21-7-20', fill: 'none', stroke: '#fff', 'stroke-opacity': 0.75, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, corazon);

  const figs = GENTE.map((p, i) => ({ p, i, sombra: el('ellipse', { cy: SUELO + 2, rx: 17, ry: 3.6, fill: '#101828', opacity: 0.12 }, sombras) }));
  // Los de fuera primero: el del centro queda delante.
  for (const f of [figs[0], figs[4], figs[1], figs[3], figs[2]]) {
    const { p } = f;
    f.g = el('g', {}, cuerpos);
    f.g.innerHTML = `<path d="M-6-32V-3M6-32V-3" stroke="#46557f" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M-7 0H-3M7 0H3" stroke="#28335a" stroke-width="5" stroke-linecap="round"/><path d="M-15-68Q-15-76-7-77H7Q15-76 15-68L13.5-34Q13-28 7-28H-7Q-13-28-13.5-34Z" fill="${p.ropa}"/><path d="M-13.8-40L-13.5-34Q-13-28-7-28H7Q13-28 13.5-34L13.8-40Q0-34-13.8-40Z" fill="${p.oscuro}" opacity=".45"/><rect x="-4.5" y="-84" width="9" height="11" rx="4" fill="${p.piel}"/>`;
    f.cabeza = el('g', {}, f.g);
    f.cabeza.innerHTML = `${pelo(p, true)}<circle r="13" fill="${p.piel}"/>${pelo(p, false)}<g class="ojos"><circle cx="-4.6" cy="1" r="1.6" fill="#2b211d"/><circle cx="4.6" cy="1" r="1.6" fill="#2b211d"/></g><path class="felices" d="M-7 2Q-4.6-1.2-2.2 2M2.2 2Q4.6-1.2 7 2" fill="none" stroke="#2b211d" stroke-width="1.6" stroke-linecap="round"/><circle cx="-8" cy="5.4" r="2.3" fill="#ff7d7d" opacity=".45"/><circle cx="8" cy="5.4" r="2.3" fill="#ff7d7d" opacity=".45"/><path d="M-3.6 5.4Q0 9.4 3.6 5.4" fill="none" stroke="#a63d2f" stroke-width="1.6" stroke-linecap="round"/>`;
    f.ojos = f.cabeza.querySelector('.ojos');
    f.felices = f.cabeza.querySelector('.felices');
  }
  for (const f of figs) {
    f.brazos = [-1, 1].map((lado) => {
      const fuera = (f.i === 0 && lado < 0) || (f.i === 4 && lado > 0);
      return { lado, fuera, linea: el('path', { stroke: f.p.oscuro }, fuera ? delante : detras), mano: el('circle', { r: 4.7, fill: f.p.piel }, manos), manoAtras: fuera ? null : el('circle', { r: 4.7, fill: f.p.piel, stroke: 'none' }, detras) };
    });
  }
  const minis = Array.from({ length: 7 }, (_, i) => ({ n: el('path', { d: CORAZON, opacity: 0 }, chispas), a: -Math.PI * (0.08 + (0.84 * i) / 6), d: 34 + (i % 3) * 13 }));

  function dibujar(e, ahora) {
    const abre = suave((e + 100) / 450); // abren los brazos
    const junta = rebote((e - 250) / 1150); // se acercan
    const cierra = suave((e - 800) / 650); // se rodean
    const quietos = e < 0 ? 1 : 1 - cierra;
    const pecho = 1 + 0.012 * Math.sin(ahora / 520) * cierra;
    const vaiven = Math.sin(ahora / 900) * 1.6 * cierra;
    const pos = figs.map(({ p, i }) => {
      const x = 160 + mezcla(p.x * 1.62, p.x * 0.93, junta) + vaiven;
      const salto = Math.abs(Math.sin(ahora / 330 + i * 1.3)) * 2.4 * quietos;
      return { x, y: SUELO - salto, s: p.s };
    });
    figs.forEach((f, i) => {
      const q = pos[i];
      f.sombra.setAttribute('cx', q.x);
      f.g.setAttribute('transform', `translate(${q.x} ${q.y}) scale(${q.s * pecho} ${q.s / pecho})`);
      const giro = -Math.sign(f.p.x) * mezcla(0, Math.abs(f.p.x) > 50 ? 11 : 6, cierra) + Math.sin(ahora / 700 + i) * 1.5;
      f.cabeza.setAttribute('transform', `translate(${(-Math.sign(f.p.x) * 2.5 * cierra).toFixed(2)} -92) rotate(${giro.toFixed(2)})`);
      const parpadeo = (ahora + i * 730) % 3300 < 130;
      f.ojos.setAttribute('opacity', cierra > 0.55 || parpadeo ? 0 : 1);
      f.felices.setAttribute('opacity', cierra > 0.55 || parpadeo ? 1 : 0);
      for (const b of f.brazos) {
        const hx = q.x + b.lado * 12 * q.s;
        const hy = q.y - 69 * q.s;
        // Colgando → abiertos → sobre el hombro de al lado (o cerrando el grupo por delante, los de fuera)
        let mx = q.x + b.lado * mezcla(19, 33, abre) * q.s;
        let my = q.y - mezcla(38, 64, abre) * q.s;
        const v = pos[b.fuera ? i - b.lado : i + b.lado];
        const fx = b.fuera ? v.x - b.lado * -6 : v.x + b.lado * 11 * v.s;
        const fy = b.fuera ? v.y - 50 * v.s : v.y - 67 * v.s;
        mx = mezcla(mx, fx, cierra);
        my = mezcla(my, fy, cierra);
        const cx = (hx + mx) / 2 + b.lado * mezcla(4, b.fuera ? 9 : 0, cierra);
        const cy = (hy + my) / 2 + mezcla(3, b.fuera ? 9 : 5, cierra);
        b.linea.setAttribute('d', `M${hx.toFixed(1)} ${hy.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`);
        b.mano.setAttribute('cx', mx);
        b.mano.setAttribute('cy', my);
        // La mano pasa por detrás del vecino y solo asoma al apoyarse en su hombro.
        if (b.manoAtras) {
          b.manoAtras.setAttribute('cx', mx);
          b.manoAtras.setAttribute('cy', my);
          b.mano.setAttribute('opacity', e < 0 ? 1 : suave((cierra - 0.8) / 0.2).toFixed(2));
        }
      }
    });
    // Corazón: sube, aparece y late «pum-pum»
    const nace = rebote((e - 1350) / 520);
    const ve = lim((e - 1350) / 200);
    const ciclo = (((e - 1900) % 1150) + 1150) % 1150;
    const golpe = (c) => Math.exp(-(((ciclo - c) / 75) ** 2));
    const late = e > 1900 ? 0.17 * golpe(110) + 0.11 * golpe(350) : 0;
    corazon.setAttribute('opacity', ve);
    corazon.setAttribute('transform', `translate(160 ${mezcla(52, 30, suave((e - 1350) / 520)).toFixed(2)}) scale(${Math.max(0.01, nace * (0.86 + late)).toFixed(3)})`);
    const onda = e > 1900 ? ciclo / 1150 : 1;
    halo.setAttribute('r', 16 + onda * 22);
    halo.setAttribute('opacity', (0.45 * (1 - onda)).toFixed(3));
    const vuela = (e - 1500) / 1300;
    for (const m of minis) {
      const k = 1 - (1 - lim(vuela)) ** 3;
      m.n.setAttribute('opacity', vuela > 0 && vuela < 1 ? (1 - vuela).toFixed(3) : 0);
      m.n.setAttribute('transform', `translate(${(160 + Math.cos(m.a) * m.d * 2.1 * k).toFixed(1)} ${(34 + Math.sin(m.a) * m.d * 0.55 * k).toFixed(1)}) scale(.24)`);
    }
  }

  if (sinMovimiento()) {
    dibujar(1900, 0);
    return svg;
  }
  let visto = false;
  const nacido = performance.now();
  const paso = (t) => {
    if (!svg.isConnected) {
      if (!visto && t - nacido < 2000) requestAnimationFrame(paso);
      return;
    }
    visto = true;
    const i = inicio();
    dibujar(i == null ? -1000 : t - i, t);
    requestAnimationFrame(paso);
  };
  dibujar(-1000, 0);
  requestAnimationFrame(paso);
  return svg;
}
