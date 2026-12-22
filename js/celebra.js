// Animaciones del calendario: despegue, aterrizaje, aniversario y regreso, más el confeti a toda pantalla del día de salida.
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lim = (v) => Math.max(0, Math.min(1, v));
const suave = (v) => { const x = lim(v); return x * x * (3 - 2 * x); };

// ---- Confeti en 3D: cada pieza gira en el espacio, recibe luz y se acerca o se aleja. No estorba al tocar.
const COLORES = [[47, 91, 255], [255, 59, 86], [255, 194, 46], [54, 224, 139], [255, 111, 193], [143, 107, 255], [39, 196, 255]];
const FORMAS = {
  papel: [[-1, -0.7], [1, -0.7], [1, 0.7], [-1, 0.7]],
  estrella: Array.from({ length: 10 }, (_, i) => [Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.55 : 1.25), Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.55 : 1.25)]),
  disco: Array.from({ length: 14 }, (_, i) => [Math.cos((i * Math.PI) / 7) * 0.85, Math.sin((i * Math.PI) / 7) * 0.85]),
};
const NOMBRES = ['papel', 'cinta', 'estrella', 'papel', 'disco', 'cinta'];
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
  const FOCO = 620; // distancia de la cámara
  const azar = (a, b) => a + Math.random() * (b - a);
  const piezas = Array.from({ length: 130 }, (_, i) => {
    const izq = i % 2 === 0; // dos cañones, uno a cada lado del mensaje
    return {
      x: (izq ? r.left : r.right) - W / 2, y: r.bottom - H / 2, z: 0,
      vx: (izq ? 1 : -1) * azar(-60, 520), vy: azar(-1150, -420), vz: azar(-420, 420),
      a: azar(0, 6.3), b: azar(0, 6.3), c: azar(0, 6.3), va: azar(-9, 9), vb: azar(-9, 9), vc: azar(-4, 4),
      s: azar(5.5, 9.5), col: COLORES[i % COLORES.length], f: NOMBRES[i % NOMBRES.length], brillo: i % 3 === 0, d: azar(0, 0.16),
    };
  });
  // Gira un punto de la pieza y lo proyecta en pantalla.
  const punto = (p, x, y, z) => {
    const [ca, sa, cb, sb, cc, sc] = p.giro;
    const y1 = y * ca - z * sa;
    let z1 = y * sa + z * ca;
    const x1 = x * cb + z1 * sb;
    z1 = z1 * cb - x * sb;
    const k = FOCO / Math.max(120, FOCO + p.z + z1);
    return [W / 2 + (p.x + x1 * cc - y1 * sc) * k, H / 2 + (p.y + x1 * sc + y1 * cc) * k];
  };
  const cara = (pts, col, luz, alfa) => {
    ctx.globalAlpha = alfa;
    const q = (v) => Math.round(luz > 1 ? v + (255 - v) * Math.min(1, luz - 1) : v * luz);
    ctx.fillStyle = `rgb(${q(col[0])},${q(col[1])},${q(col[2])})`;
    ctx.beginPath();
    pts.forEach((a, i) => (i ? ctx.lineTo(a[0], a[1]) : ctx.moveTo(a[0], a[1])));
    ctx.closePath();
    ctx.fill();
  };
  const DURA = 3800;
  const t0 = performance.now();
  let antes = t0;
  const paso = (t) => {
    const dt = Math.min(0.034, Math.max(0, (t - antes) / 1000));
    antes = t;
    const e = t - t0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const alfa = 1 - suave((e - DURA + 900) / 900);
    piezas.sort((m, n) => n.z - m.z); // lo lejano se pinta antes
    for (const p of piezas) {
      if (e / 1000 < p.d) continue;
      const roce = Math.exp(-1.5 * dt);
      p.vx *= roce;
      p.vz *= roce;
      p.vy = p.vy * roce + 640 * dt;
      p.x += (p.vx + Math.sin(e / 240 + p.c) * 34) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.a += p.va * dt;
      p.b += p.vb * dt;
      p.c += p.vc * dt;
      p.giro = [Math.cos(p.a), Math.sin(p.a), Math.cos(p.b), Math.sin(p.b), Math.cos(p.c), Math.sin(p.c)];
      // Luz según hacia dónde mira la cara; las metálicas dan un destello.
      const n = Math.abs(Math.cos(p.a) * Math.cos(p.b));
      const luz = 0.72 + 0.36 * n + (p.brillo ? 0.75 * n ** 14 : 0);
      if (p.f === 'cinta') {
        // Serpentina ondulada: tramos con su propia luz
        const T = 7;
        const borde = (i, l) => punto(p, (i - T / 2) * p.s * 0.62, l * p.s * 0.42, Math.sin(i * 1.05 + e / 170) * p.s * 0.75);
        for (let i = 0; i < T; i++) cara([borde(i, -1), borde(i + 1, -1), borde(i + 1, 1), borde(i, 1)], p.col, luz * (0.86 + 0.24 * Math.cos(i * 1.05 + e / 170)), alfa);
      } else cara(FORMAS[p.f].map(([x, y]) => punto(p, x * p.s, y * p.s, p.f === 'papel' ? x * x * p.s * 0.35 : 0)), p.col, luz, alfa);
    }
    if (e < DURA) requestAnimationFrame(paso);
    else cv.remove();
  };
  requestAnimationFrame(paso);
}

// ---- Escenas en 3D (vídeos cortos y mudos). `bucle`: segundo al que vuelve al terminar, para que nunca se quede parada.
const ESCENAS = {
  despegue: { texto: 'Un avión despega de noche entre fuegos artificiales y confeti', bucle: 4.6 },
  aterrizaje: { texto: 'Un avión aterriza en Madrid junto a la bandera de España', bucle: 4.6 },
  beso: { texto: 'Claudia y Roberto se besan bajo un anillo de boda y luego saludan, rodeados de corazones que laten', bucle: 5.2 },
  abrazo: { texto: 'Cinco personas se abrazan bajo un corazón que late', bucle: 3.8 },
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
  // Dos copias superpuestas: mientras una termina, la otra espera ya colocada al inicio del bucle. Así no hay corte.
  const videos = [0, 1].map(() => {
    const v = document.createElement('video');
    v.muted = v.defaultMuted = v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('muted', '');
    v.disablePictureInPicture = true;
    v.preload = 'auto';
    return v;
  });
  let activo = 0;
  caja.append(videos[1], videos[0]);
  const seguir = () => videos[activo].play().catch((e) => e.name === 'NotAllowedError' && fija());
  const espera = (v) => {
    v.pause();
    v.currentTime = bucle;
  };
  videos.forEach((v, i) => {
    v.addEventListener('ended', () => {
      if (i !== activo) return;
      activo = 1 - i;
      const otro = videos[activo];
      const cambiar = () => {
        otro.style.zIndex = 1;
        v.style.zIndex = 0;
        espera(v);
      };
      if (otro.requestVideoFrameCallback) otro.requestVideoFrameCallback(cambiar);
      else otro.addEventListener('timeupdate', cambiar, { once: true });
      seguir();
    });
  });
  videos[0].style.zIndex = 1;
  prepararEscena(nombre).then((url) => {
    videos[0].src = url;
    seguir();
    videos[1].addEventListener('loadedmetadata', () => espera(videos[1]), { once: true });
    videos[1].src = url;
  }, fija);
  // Al redibujar Inicio se reutiliza la misma caja: solo hay que reanudar.
  caja.seguir = () => caja.isConnected && videos[activo].src && videos[activo].paused && seguir();
  return caja;
}
