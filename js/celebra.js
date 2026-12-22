// Animaciones del calendario: confeti el día de salida, beso en 3D el del aniversario y abrazo en 3D el de regreso.
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lim = (v) => Math.max(0, Math.min(1, v));
const suave = (v) => { const x = lim(v); return x * x * (3 - 2 * x); };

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

// ---- Escenas en 3D (vídeos cortos y mudos): el abrazo del regreso y el beso del aniversario.
// `bucle`: segundo al que vuelve al terminar (el corazón sigue latiendo). Sin él, se queda en la última imagen.
const ESCENAS = {
  abrazo: { texto: 'Cinco personas se abrazan bajo un corazón que late', bucle: 3.8 },
  beso: { texto: 'Claudia y Roberto se besan bajo un anillo de boda, rodeados de corazones que laten' },
};
const ficheros = new Map();
// Se descarga entero (o sale del móvil, sin conexión): Safari no reproduce por trozos lo guardado sin internet.
export function prepararEscena(nombre) {
  if (!ficheros.has(nombre)) {
    ficheros.set(
      nombre,
      fetch('./media/' + nombre + '.mp4')
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('sin vídeo'))))
        .then((b) => URL.createObjectURL(new Blob([b], { type: 'video/mp4' })))
        .catch((e) => {
          ficheros.delete(nombre);
          throw e;
        })
    );
  }
  return ficheros.get(nombre);
}

export function escena(nombre) {
  const { texto, bucle } = ESCENAS[nombre];
  const caja = document.createElement('div');
  caja.className = 'escena escena--' + nombre;
  caja.setAttribute('role', 'img');
  caja.setAttribute('aria-label', texto);
  // Imagen final: es lo que se ve si el móvil no deja reproducir o pide menos movimiento.
  const fija = () => {
    const img = new Image();
    img.src = './media/' + nombre + '.webp';
    img.alt = '';
    caja.replaceChildren(img);
  };
  if (sinMovimiento()) {
    fija();
    return caja;
  }
  const v = document.createElement('video');
  v.muted = v.defaultMuted = v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('muted', '');
  v.disablePictureInPicture = true;
  v.preload = 'auto';
  caja.append(v);
  const seguir = () => v.play().catch((e) => e.name === 'NotAllowedError' && fija());
  if (bucle)
    v.addEventListener('ended', () => {
      v.currentTime = bucle;
      seguir();
    });
  prepararEscena(nombre).then((url) => {
    v.src = url;
    seguir();
  }, fija);
  // Al redibujar Inicio se reutiliza la misma caja: solo hay que reanudar.
  caja.seguir = () => v.isConnected && v.src && v.paused && (bucle || !v.ended) && seguir();
  return caja;
}
