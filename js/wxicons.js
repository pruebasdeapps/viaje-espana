// Biblioteca de iconos del tiempo (SVG a color): día, tarde, noche y cada condición.
// Se elige el icono con wxKind() según lo que pasa de verdad (lluvia medida, nubes, hora del día y temperatura).

const SUN_FILL = '#FFCB3D';
const SUN_RAY = '#FFAE1F';
const CLOUD_STROKE = 'rgba(40,60,100,.22)';

function sun(cx, cy, r) {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const x1 = cx + Math.cos(a) * (r + 4);
    const y1 = cy + Math.sin(a) * (r + 4);
    const x2 = cx + Math.cos(a) * (r + 8);
    const y2 = cy + Math.sin(a) * (r + 8);
    rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }
  return `<g stroke="${SUN_RAY}" stroke-width="3" stroke-linecap="round">${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${SUN_FILL}"/>`;
}
function moon(x, y, s) {
  return `<path transform="translate(${x} ${y}) scale(${s})" d="M28 2a22 22 0 1 0 22 34 18 18 0 0 1-22-34z" fill="#FFE9A3" stroke="rgba(120,100,30,.25)" stroke-width="1.2" stroke-linejoin="round"/>`;
}
function stars(list) {
  return list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFF6CC"/>`).join('');
}
function cloud(x, y, s, fill) {
  return `<path transform="translate(${x} ${y}) scale(${s})" d="M12 36h24a9 9 0 0 0 1.2-17.9A13 13 0 0 0 12.6 22.6 7 7 0 0 0 12 36z" fill="${fill}" stroke="${CLOUD_STROKE}" stroke-width="1.4" stroke-linejoin="round"/>`;
}
function drops(xs, y, len, w, col = '#4DA3FF') {
  return `<g stroke="${col}" stroke-width="${w}" stroke-linecap="round">${xs.map((x) => `<line x1="${x}" y1="${y}" x2="${x - len * 0.35}" y2="${y + len}"/>`).join('')}</g>`;
}
function flake(x, y, r) {
  return `<g stroke="#9FD0FF" stroke-width="2" stroke-linecap="round"><line x1="${x - r}" y1="${y}" x2="${x + r}" y2="${y}"/><line x1="${x}" y1="${y - r}" x2="${x}" y2="${y + r}"/><line x1="${x - r * 0.7}" y1="${y - r * 0.7}" x2="${x + r * 0.7}" y2="${y + r * 0.7}"/><line x1="${x - r * 0.7}" y1="${y + r * 0.7}" x2="${x + r * 0.7}" y2="${y - r * 0.7}"/></g>`;
}
const bolt = '<polygon points="34,36 25,50 32,50 29,60 42,43 34,43 38,36" fill="#FFD43B" stroke="#F0A500" stroke-width="1.4" stroke-linejoin="round"/>';
function horizonSun(cx, r) {
  let rays = '';
  for (const deg of [-90, -55, -125, -20, -160]) {
    const a = (deg * Math.PI) / 180;
    rays += `<line x1="${(cx + Math.cos(a) * (r + 4)).toFixed(1)}" y1="${(40 + Math.sin(a) * (r + 4)).toFixed(1)}" x2="${(cx + Math.cos(a) * (r + 9)).toFixed(1)}" y2="${(40 + Math.sin(a) * (r + 9)).toFixed(1)}"/>`;
  }
  return `<g stroke="#FF8A3D" stroke-width="3" stroke-linecap="round">${rays}</g><path d="M${cx - r} 40a${r} ${r} 0 0 1 ${r * 2} 0z" fill="#FF9F43"/><g stroke-linecap="round" stroke-width="3"><line x1="12" y1="40" x2="52" y2="40" stroke="#FFC98A"/><line x1="18" y1="47" x2="46" y2="47" stroke="#FFD9AE"/><line x1="25" y1="54" x2="39" y2="54" stroke="#FFE7CC"/></g>`;
}

const W = '#FFFFFF';
const SHAPES = {
  despejado: () => sun(32, 32, 12),
  casi: () => sun(25, 26, 10) + cloud(20, 26, 0.7, W),
  parcial: () => sun(42, 22, 9) + cloud(4, 22, 1, W),
  nublado: () => cloud(18, 8, 0.95, '#C9D3E8') + cloud(2, 18, 1.1, W),
  niebla: () => cloud(8, 4, 1, '#E3E9F5') + '<g stroke="#B7C4DD" stroke-width="3.4" stroke-linecap="round"><line x1="12" y1="44" x2="52" y2="44"/><line x1="16" y1="51" x2="48" y2="51"/><line x1="12" y1="58" x2="40" y2="58"/></g>',
  llovizna: () => cloud(4, 6, 1.1, '#DCE3F2') + drops([22, 32, 42], 46, 7, 2.6, '#7DB9FF'),
  lluvia: () => cloud(4, 4, 1.1, '#C3CCE0') + drops([20, 31, 42], 45, 11, 3.4),
  'lluvia-fuerte': () => cloud(4, 2, 1.1, '#93A1C0') + drops([16, 26, 36, 46], 44, 14, 3.6, '#3E92F5'),
  'lluvia-sol': () => sun(44, 18, 8) + cloud(2, 12, 1, '#E8EDF8') + drops([20, 31, 42], 46, 10, 3.2),
  tormenta: () => cloud(4, 2, 1.1, '#8793B2') + bolt,
  nieve: () => cloud(4, 4, 1.1, '#DFE7F6') + flake(20, 50, 4.5) + flake(32, 55, 4.5) + flake(44, 50, 4.5),
  aguanieve: () => cloud(4, 4, 1.1, '#CBD5E8') + drops([22], 45, 10, 3.4) + flake(35, 51, 4.5) + flake(45, 55, 4),
  noche: () => moon(8, 6, 1.05) + stars([[48, 14, 1.8], [54, 28, 1.3], [44, 6, 1.2]]),
  'noche-casi': () => moon(4, 4, 0.9) + stars([[50, 12, 1.6]]) + cloud(20, 28, 0.72, W),
  'noche-parcial': () => moon(26, 0, 0.62) + cloud(4, 20, 1, '#E4EAF6'),
  atardecer: () => horizonSun(32, 12),
  'atardecer-nubes': () => horizonSun(26, 10) + cloud(26, 18, 0.62, W),
};
const DESC = {
  despejado: 'Soleado',
  casi: 'Casi despejado',
  parcial: 'Parcialmente nublado',
  nublado: 'Nublado',
  niebla: 'Niebla',
  llovizna: 'Llovizna ligera',
  lluvia: 'Lluvia',
  'lluvia-fuerte': 'Lluvia fuerte',
  'lluvia-sol': 'Chubascos con claros',
  tormenta: 'Tormenta',
  nieve: 'Nieve',
  aguanieve: 'Aguanieve',
  noche: 'Noche despejada',
  'noche-casi': 'Noche casi despejada',
  'noche-parcial': 'Noche con nubes',
  atardecer: 'Atardecer despejado',
  'atardecer-nubes': 'Atardecer con nubes',
};
// Icono de una sola línea equivalente (para sitios donde solo caben los iconos simples de la app)
const LEGACY = { despejado: 'sol', casi: 'sol', parcial: 'parcial', nublado: 'nube', niebla: 'niebla', llovizna: 'lluvia', lluvia: 'lluvia', 'lluvia-fuerte': 'lluvia', 'lluvia-sol': 'parcial', tormenta: 'tormenta', nieve: 'nieve', aguanieve: 'nieve', noche: 'nube', 'noche-casi': 'nube', 'noche-parcial': 'nube', atardecer: 'sol', 'atardecer-nubes': 'parcial' };

export const wxKinds = Object.keys(SHAPES);
export const wxDesc = (kind) => DESC[kind] || 'Tiempo';
export const wxLegacyIcon = (kind) => LEGACY[kind] || 'nube';

export function wxSVG(kind, size = 48) {
  const body = (SHAPES[kind] || SHAPES.nublado)();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${wxDesc(kind)}">${body}</svg>`;
}
export function wxIcon(kind, size = 48) {
  const span = document.createElement('span');
  span.className = 'wxi';
  span.style.display = 'inline-flex';
  span.innerHTML = wxSVG(kind, size);
  return span;
}

// ---- Elegir el icono: lo que pasa de verdad, no el peor código del día.
// ventana: { horas, precip (mm), nubes (% medio), codigos [..], temp (°C medio), noche, tarde }
export function wxKind(v) {
  const { horas = 1, precip = 0, nubes = 0, codigos = [], temp = 15, noche = false, tarde = false } = v;
  const tiene = (...cs) => codigos.some((c) => cs.includes(c));
  const lluvia = precip >= 0.3;
  const tasa = precip / Math.max(1, horas);
  if (lluvia && tiene(95, 96, 99)) return 'tormenta';
  const nieveCod = tiene(71, 73, 75, 77, 85, 86);
  if (nieveCod && lluvia) {
    if (temp <= 2.5) return 'nieve';
    if (temp <= 6) return 'aguanieve';
  }
  if (!nieveCod || temp > 6) {
    if (lluvia) {
      if (tasa >= 2.5) return 'lluvia-fuerte';
      if (tasa >= 0.3) return !noche && nubes < 75 ? 'lluvia-sol' : 'lluvia';
      return !noche && nubes < 60 ? 'lluvia-sol' : 'llovizna';
    }
  }
  const niebla = codigos.length && codigos.filter((c) => c === 45 || c === 48).length >= Math.max(1, Math.ceil(codigos.length / 2));
  if (niebla) return 'niebla';
  const base = nubes < 15 ? 'despejado' : nubes < 40 ? 'casi' : nubes < 75 ? 'parcial' : 'nublado';
  if (noche) return base === 'despejado' ? 'noche' : base === 'casi' ? 'noche-casi' : base === 'parcial' ? 'noche-parcial' : 'nublado';
  if (tarde) return base === 'despejado' ? 'atardecer' : base === 'casi' || base === 'parcial' ? 'atardecer-nubes' : 'nublado';
  return base;
}
