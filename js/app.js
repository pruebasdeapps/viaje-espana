import { CONFIG, SYNC_ENABLED } from './config.js';
import { initStore, subscribe, getDedupeCount } from './store.js';
import { get as getSetting, subscribe as onSetting } from './settings.js';
import { initSync, onStatus, currentUser, syncNow, login, signup, logout } from './sync.js';
import { verComo, setVerComo, loadMyProfile, myProfile, fetchLoginList, cachedLoginList, claimAdmin, clearProfile, verifyAccessCode } from './profiles.js';
import { persistStorage } from './db.js';
import { h, clear, toast, icon, ensurePerson, onViewCleanup, runViewCleanup, avatar, overlayOpen, closeTopOverlay } from './ui.js';
import { openSearch } from './modules/buscar.js';
import { chipClima } from './climaBarra.js';
import { iniciarIndicadores } from './indicador.js';
import { iniciarPlegado } from './plegado.js';
import { iniciarTabDeslizar } from './tabdeslizar.js';
import { aplicarCristal } from './cristal.js';
import { iniciarLente } from './lente.js';
import { iniciarToque } from './toque.js';

import * as hoy from './modules/hoy.js';
import * as itinerario from './modules/itinerario.js';
import * as lugares from './modules/lugares.js';
import * as gastos from './modules/gastos.js';
import * as hospedajes from './modules/hospedajes.js';
import * as mas from './modules/mas.js';
import * as documentos from './modules/documentos.js';
import * as notas from './modules/notas.js';
import * as enlaces from './modules/enlaces.js';
import * as ajustes from './modules/ajustes.js';
import * as recordatorios from './modules/recordatorios.js';
import * as mapa from './modules/mapa.js';
import * as seguro from './modules/seguro.js';
import * as cartera from './modules/cartera.js';
import * as frases from './modules/frases.js';
import * as compartido from './modules/compartido.js';
import { openAdd } from './modules/anadir.js';
import { connPill } from './modules/conexion.js';
import { startReminderLoop } from './modules/recordatorios.js';
import { flushUploads } from './media.js';
import { maybeStartTour } from './tour.js';
import { autoSaveMine } from './modules/documentos.js';
import { refreshFx, onFx } from './fx.js';

const MODULES = { hoy, itinerario, lugares, gastos, hospedajes, mas, documentos, notas, enlaces, ajustes, recordatorios, mapa, seguro, cartera, frases, compartido };

const TABS = [
  { key: 'hoy', label: 'Inicio', icon: 'inicio' },
  { key: 'itinerario', label: 'Plan', icon: 'calendario' },
  { key: 'add', label: 'Añadir', icon: 'plus', add: true },
  { key: 'gastos', label: 'Gastos', icon: 'euro' },
  { key: 'mas', label: 'Más', icon: 'mas' },
];

const SECONDARY = ['documentos', 'notas', 'enlaces', 'hospedajes', 'ajustes', 'recordatorios', 'seguro'];

function currentRoute() {
  const key = (location.hash.replace(/^#\/?/, '') || 'hoy').split('/')[0];
  return MODULES[key] ? key : 'hoy';
}

function activeTab(key) {
  if (key === 'mapa' || key === 'lugares') return 'itinerario';
  return SECONDARY.includes(key) ? 'mas' : key;
}

function renderTabbar() {
  const nav = document.getElementById('tabbar');
  clear(nav);
  const active = activeTab(currentRoute());
  const inner = h('div', { class: 'tabbar__inner' });
  for (const item of TABS) {
    if (item.add) {
      inner.append(h('button', { class: 'tab tab--add', type: 'button', 'aria-label': 'Añadir', onClick: openAdd }, h('span', { class: 'tab__plus' }, icon('plus', { size: 26, strokeWidth: 2.6 }))));
      continue;
    }
    const on = item.key === active;
    inner.append(
      h(
        'a',
        { class: 'tab' + (on ? ' tab--active' : ''), href: '#/' + item.key, 'aria-label': item.label, 'aria-current': on ? 'page' : null },
        h('span', { class: 'tab__ic' }, icon(item.icon, { size: 23, strokeWidth: on ? 2.2 : 1.8 })),
        null
      )
    );
  }
  nav.append(inner);
}

function navButton(label, onClick, { iconName, ariaLabel, cls = '' } = {}) {
  return h(
    'button',
    { class: 'nav-btn' + (iconName && !label ? ' nav-btn--icon' : '') + (cls ? ' ' + cls : ''), onClick, 'aria-label': ariaLabel || label, title: ariaLabel || label, type: 'button' },
    iconName ? icon(iconName, { size: 22, strokeWidth: 2 }) : null,
    label ? h('span', {}, label) : null
  );
}

// Título corto que acompaña a la temperatura cuando se hace scroll.
function barTitle(key, mod) {
  if (key === 'lugares') return 'Plan';
  const t = TABS.find((x) => x.key === key && !x.add);
  return t ? t.label : pageTitle(mod);
}

function renderAppbar() {
  const header = document.getElementById('appbar');
  clear(header);
  const key = currentRoute();
  const mod = MODULES[key];

  const leading = h('div', { class: 'appbar__leading' });
  if (SECONDARY.includes(key)) {
    leading.append(navButton('Más', () => (location.hash = '#/mas'), { iconName: 'chevronL', cls: 'nav-btn--back' }));
  } else {
    leading.append(h('span', { class: 'appbar__brand' }, chipClima(), h('span', { class: 'appbar__ttl' }, barTitle(key, mod))));
  }

  const user = currentUser();
  const syncBtn = navButton('', () => (user ? syncNow() : (location.hash = '#/ajustes')), {
    iconName: user ? 'refrescar' : 'persona',
    ariaLabel: user ? 'Sincronizar' : 'Cuenta',
    cls: 'nav-btn--sync',
  });
  const off = onStatus((s) => {
    syncBtn.dataset.state = s.state;
    syncBtn.title = s.message || s.state;
  });
  onViewCleanup(off);

  const trailing = h('div', { class: 'appbar__trailing' });
  trailing.append(navButton('', openSearch, { iconName: 'buscar', ariaLabel: 'Buscar en el viaje' }));
  trailing.append(syncBtn);

  header.append(
    h('div', { class: 'appbar__bar' }, leading, h('div', { class: 'appbar__compact' }, pageTitle(mod)), trailing)
  );
  midirBarra();
}

window.__midirBarra = () => midirBarra();
// La barra de arriba se mide de verdad (muesca, barra de estado, letra grande…) y el contenido se coloca debajo.
function midirBarra() {
  const header = document.getElementById('appbar');
  if (!header) return;
  const poner = () => document.documentElement.style.setProperty('--appbar-h', Math.ceil(header.getBoundingClientRect().height) + 'px');
  poner();
  if (!midirBarra.listo) {
    midirBarra.listo = true;
    window.addEventListener('resize', poner);
    window.addEventListener('orientationchange', () => setTimeout(poner, 250));
    try {
      new ResizeObserver(poner).observe(header);
    } catch (_) {
      /* sin ResizeObserver: basta con resize */
    }
  }
}

function pageTitle(mod) {
  return typeof mod.title === 'function' ? mod.title() : mod.meta.label;
}

function renderChrome() {
  runViewCleanup();
  renderTabbar();
  renderAppbar();
  renderView();
}

let lastRenderedKey = null;
function renderView() {
  if (gated) return;
  const key = currentRoute();
  const mod = MODULES[key];
  const view = document.getElementById('view');
  const keepScroll = lastRenderedKey === key ? window.scrollY : 0;
  const animate = lastRenderedKey !== key;
  lastRenderedKey = key;
  clear(view);

  const titleWrap = h(
    'div',
    { class: 'large-title-wrap' },
    h('div', {}, h('h1', { class: 'large-title' }, pageTitle(mod)), mod.subtitle && mod.subtitle() ? h('p', { class: 'large-sub' }, mod.subtitle()) : null, (mod.meta && mod.meta.key === 'hoy') ? h('div', { class: 'conn-wrap' }, connPill()) : h('div', { class: 'conn-wrap conn-wrap--quiet' }, connPill())),
    (() => {
      const action = mod.primaryAction && mod.primaryAction();
      return action ? h('button', { class: 'title-add', type: 'button', 'aria-label': action.label || 'Añadir', title: action.label || 'Añadir', onClick: action.onClick }, icon(action.icon || 'plus', { size: 22, strokeWidth: 2.4 })) : null;
    })()
  );

  let content;
  try {
    content = mod.render();
  } catch (e) {
    console.error('render ' + key, e);
    content = h('div', { class: 'empty' }, h('p', {}, 'No se pudo mostrar esta sección. Vuelve a intentarlo.'));
  }
  view.append(h('div', { class: 'page' + (animate ? ' page--enter' : '') + ' page--' + key }, titleWrap, content));
  if (keepScroll) window.scrollTo({ top: keepScroll });
}

function updateScrolled() {
  const header = document.getElementById('appbar');
  if (!header) return;
  header.classList.toggle('is-scrolled', window.scrollY > 28);
  // Progreso continuo (0 → 1) para que el chip del tiempo se encoja poco a poco al hacer scroll.
  const sp = Math.min(1, Math.max(0, (window.scrollY - 4) / 90));
  document.documentElement.style.setProperty('--sp', sp.toFixed(3));
}

let loginGateActivo = false;
let gated = false;
let fab = null;
let fabLabel = null;

function ensureFab() {
  return; // el botón + vive en la barra inferior
  if (fab) return;
  fabLabel = h('span', { class: 'fab__label' });
  fab = h('button', { class: 'fab', type: 'button' }, icon('plus', { size: 26, strokeWidth: 2.6 }), fabLabel);
  fab.addEventListener('click', () => fab._action && fab._action());
  document.body.append(fab);
}

function setFab(action) {
  return;
  ensureFab();
  fab._action = action ? action.onClick : null;
  fab.setAttribute('aria-label', action ? action.label || 'Añadir' : '');
  fabLabel.textContent = action ? action.label || 'Añadir' : '';
  fab.classList.toggle('fab--hidden', !action || gated);
}

function setFabVisible(visible) {
  if (fab) fab.classList.toggle('fab--hidden', !visible || !fab._action);
}

function showApp() {
  gated = false;
  ensureFab();
  setFabVisible(true);
  document.getElementById('tabbar').style.display = '';
  lastRenderedKey = null;
  renderChrome();
  if (!SYNC_ENABLED) ensurePerson();
  maybeStartTour();
}

// Comprueba el perfil de la cuenta y decide qué pantalla mostrar.
async function checkProfile({ fromLogin = false } = {}) {
  if (!SYNC_ENABLED || !currentUser()) return;
  const r = await loadMyProfile();
  if (r.status === 'code') {
    renderCodeGate();
    return;
  }
  if (r.status === 'none') {
    if (r.hasAdmin) renderNoAccess();
    else renderClaimAdmin();
    return;
  }
  if (fromLogin || gated) showApp();
  else queueRender();
  if ((r.status === 'legacy' || r.status === 'offline') && !myProfile()) ensurePerson();
}

function gateShell(...children) {
  gated = true;
  loginGateActivo = false;
  runViewCleanup();
  setFabVisible(false);
  document.getElementById('tabbar').style.display = 'none';
  clear(document.getElementById('appbar'));
  const view = document.getElementById('view');
  clear(view);
  view.append(
    h(
      'div',
      { class: 'gate' },
      h(
        'div',
        { class: 'gate__card' },
        h('div', { class: 'gate__logo' }, h('img', { src: './img/brujula.svg', alt: '', width: 72, height: 72 })),
        h('h1', { class: 'gate__title' }, getSetting('tripName') || CONFIG.appName),
        ...children
      )
    )
  );
}

function renderLoginGate() {
  let selected = null;
  let userEmailMode = false;
  let cargando = !cachedLoginList().length; // sin lista guardada: esperar a la del servidor antes de dibujar
  let ultima = JSON.stringify(cachedLoginList());
  loginGateActivo = true;
  const listWrap = h('div', { class: 'who' });
  const email = h('input', { type: 'email', autocomplete: 'username', placeholder: 'correo@familia.com' });
  const pass = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Tu contraseña' });
  const emailField = h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Correo'), email);
  const passField = h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Contraseña'), pass);
  const error = h('p', { class: 'gate__error' });
  const entrar = h('button', { class: 'btn btn--primary btn--block', type: 'button' }, 'Entrar');
  const crear = h('button', { class: 'btn btn--block', type: 'button' }, 'Crear cuenta');
  const toggle = h('button', { class: 'link-btn gate__switch', type: 'button' });
  const sub = h('p', { class: 'gate__sub' });

  const paint = (list) => {
    const hasProfiles = list.length > 0;
    const emailMode = userEmailMode || (!hasProfiles && !cargando);
    sub.textContent = cargando && !hasProfiles ? ' ' : emailMode ? 'Entra con tu correo y contraseña.' : selected ? 'Hola, ' + selected.nombre + '. Escribe tu contraseña.' : '¿Quién eres?';
    listWrap.replaceChildren(
      ...(!emailMode
        ? list.map((p) =>
            h(
              'button',
              {
                class: 'who__item' + (selected && selected.nombre === p.nombre ? ' who__item--on' : ''),
                type: 'button',
                onClick: () => {
                  selected = p;
                  error.textContent = '';
                  paint(list);
                  setTimeout(() => pass.focus(), 30);
                },
              },
              avatar(p.nombre, 'lg'),
              h('span', { class: 'who__name' }, p.nombre),
              p.rol === 'admin' ? h('small', {}, 'Admin') : null
            )
          )
        : [])
    );
    const esperando = cargando && !hasProfiles;
    listWrap.style.display = emailMode ? 'none' : '';
    if (esperando) listWrap.replaceChildren(...[0, 1, 2].map(() => h('div', { class: 'who__item who__item--sk' })));
    emailField.style.display = emailMode ? '' : 'none';
    passField.style.display = emailMode || selected ? '' : 'none';
    entrar.style.display = !esperando && (emailMode || selected) ? '' : 'none';
    // Crear cuenta solo para la puesta en marcha (cuando aún no hay perfiles).
    crear.style.display = emailMode && !hasProfiles ? '' : 'none';
    toggle.style.display = hasProfiles || esperando ? '' : 'none';
    toggle.style.visibility = esperando ? 'hidden' : '';
    if (esperando) toggle.textContent = 'Entrar con correo';
    toggle.textContent = userEmailMode ? '← Elegir mi nombre' : 'Entrar con correo';
  };
  toggle.addEventListener('click', () => {
    userEmailMode = !userEmailMode;
    selected = null;
    paint(cachedLoginList());
  });

  const entrarFn = async () => {
    const mail = userEmailMode || !cachedLoginList().length ? email.value.trim() : selected && selected.email;
    if (!mail) return;
    entrar.disabled = true;
    error.textContent = '';
    try {
      await login(mail, pass.value);
      toast('¡Bienvenido!', 'success');
      await checkProfile({ fromLogin: true });
      syncNow({ quiet: true });
    } catch (e) {
      error.textContent = /invalid/i.test(e.message || '') ? 'Contraseña incorrecta' : e.message || 'No se pudo iniciar sesión';
    } finally {
      entrar.disabled = false;
    }
  };
  entrar.addEventListener('click', entrarFn);
  pass.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') entrarFn();
  });

  crear.addEventListener('click', async () => {
    crear.disabled = true;
    error.textContent = '';
    try {
      await signup(email.value.trim(), pass.value);
      if (!currentUser()) {
        error.textContent = 'Cuenta creada. Revisa tu correo para confirmarla y luego entra.';
        return;
      }
      toast('Cuenta creada', 'success');
      await checkProfile({ fromLogin: true });
    } catch (e) {
      error.textContent = e.message || 'No se pudo crear la cuenta';
    } finally {
      crear.disabled = false;
    }
  });

  gateShell(sub, listWrap, emailField, passField, h('div', { class: 'gate__actions' }, entrar, crear), error, toggle);
  paint(cachedLoginList());
  fetchLoginList().then((list) => {
    const eraCargando = cargando;
    cargando = false;
    if (!(gated && document.body.contains(listWrap))) return;
    const nueva = JSON.stringify(list);
    if (nueva === ultima && !eraCargando) return; // misma lista que ya se ve: no repintar
    ultima = nueva;
    paint(list);
  });
}

function renderClaimAdmin() {
  const people = getSetting('people') || [];
  const nombre = h('input', { type: 'text', value: people[0] || 'Sebastian', placeholder: 'Tu nombre' });
  const error = h('p', { class: 'gate__error' });
  const ok = h('button', { class: 'btn btn--primary btn--block', type: 'button' }, 'Soy el administrador');
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    error.textContent = '';
    try {
      await claimAdmin(nombre.value.trim() || 'Admin');
      toast('Listo: eres el administrador', 'success');
      showApp();
      syncNow({ quiet: true });
      setTimeout(() => (location.hash = '#/ajustes'), 400);
    } catch (e) {
      error.textContent = e.message;
    } finally {
      ok.disabled = false;
    }
  });
  gateShell(
    h('p', { class: 'gate__sub' }, 'Primer paso: esta cuenta será la del administrador del viaje. Luego podrás crear los perfiles de la familia desde Configuración.'),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Tu nombre'), nombre),
    h('div', { class: 'gate__actions' }, ok, h('button', { class: 'btn btn--block', type: 'button', onClick: doLogout }, 'Cerrar sesión')),
    error
  );
}

function renderCodeGate() {
  const code = h('input', { type: 'text', inputmode: 'text', autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: 'false', maxlength: 12, placeholder: 'ABCD-1234', class: 'gate__code' });
  const error = h('p', { class: 'gate__error' });
  const ok = h('button', { class: 'btn btn--primary btn--block', type: 'button' }, 'Autorizar este móvil');
  const go = async () => {
    if (!code.value.trim()) return;
    ok.disabled = true;
    error.textContent = '';
    try {
      await verifyAccessCode(code.value.trim());
      toast('Móvil autorizado', 'success');
      await checkProfile({ fromLogin: true });
      syncNow({ quiet: true });
    } catch (e) {
      error.textContent = e.message;
    } finally {
      ok.disabled = false;
    }
  };
  ok.addEventListener('click', go);
  code.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  gateShell(
    h('p', { class: 'gate__sub' }, 'Por seguridad, la primera vez en cada móvil hay que escribir tu código de acceso personal. Te lo da el administrador del viaje.'),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Código de acceso'), code),
    h('div', { class: 'gate__actions' }, ok, h('button', { class: 'btn btn--block', type: 'button', onClick: doLogout }, 'Cerrar sesión')),
    error
  );
  setTimeout(() => code.focus(), 200);
}

function renderNoAccess() {
  gateShell(
    h('p', { class: 'gate__sub' }, 'Esta cuenta todavía no tiene acceso al viaje. Pide al administrador que te cree un perfil y entra con tu nombre.'),
    h('div', { class: 'gate__actions' }, h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: doLogout }, 'Volver a la entrada'))
  );
}

async function doLogout() {
  await logout();
  clearProfile();
  renderLoginGate();
}

function applyTheme() {
  const t = getSetting('theme');
  const root = document.documentElement;
  root.setAttribute('data-theme', t === 'dark' || t === 'system' ? t : 'light');
  aplicarCristal();
  const meta = document.querySelector('meta[name="theme-color"]');
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (meta) meta.setAttribute('content', dark ? '#14161c' : '#fbf8f3');
  document.title = getSetting('tripName') || CONFIG.appName;
}

let renderQueued = false;
function queueRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    if (!gated) renderChrome();
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    const bar = h(
      'button',
      {
        class: 'update-bar',
        type: 'button',
        onClick: () => {
          reloading = true;
          location.reload();
        },
      },
      icon('refrescar', { size: 18, strokeWidth: 2.2 }),
      h('span', {}, 'Nueva versión disponible · Toca para actualizar')
    );
    document.body.append(bar);
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  });
}

// Gestos de móvil: deslizar desde el borde izquierdo para volver; deslizar a los lados para cambiar entre Itinerario, Mapa y Lugares.
// Profundidad de navegación dentro de la app (para saber si «atrás» sigue dentro de la app).
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let lastNav = 0;
function puedeVolver() {
  const st = history.state;
  return !!(st && st.nav > 0);
}
// Cada pantalla nueva guarda su profundidad en el historial; al volver o avanzar se lee de ahí.
function seguirNavegacion() {
  try {
    const st = history.state;
    if (!st || st.nav == null) history.replaceState({ ...(st || {}), nav: 0 }, '');
    lastNav = (history.state && history.state.nav) || 0;
  } catch {}
  window.addEventListener('hashchange', () => {
    try {
      const st = history.state;
      if (st && st.nav != null) lastNav = st.nav; // volver/avanzar: entrada ya conocida
      else {
        lastNav += 1; // pantalla nueva
        history.replaceState({ ...(st || {}), nav: lastNav }, '');
      }
    } catch {}
  });
}

function setupSwipeNav() {
  seguirNavegacion();
  const PLAN = ['itinerario', 'lugares'];
  let x0 = 0;
  let y0 = 0;
  let edge = false;
  let ok = false;
  const route = () => (location.hash || '#/hoy').replace(/^#\//, '').split(/[/?]/)[0];
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return (ok = false);
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      edge = !IOS && (x0 < 24 || x0 > window.innerWidth - 24);
      const t = e.target;
      ok = !(t.closest && t.closest('input, textarea, select, .chips--scroll, .daystrip, .tour, .cam, .docview, .sheet-overlay'));
      if (edge) ok = true;
    },
    { passive: true }
  );
  document.addEventListener(
    'touchend',
    (e) => {
      if (!ok || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - x0;
      const dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dy) > 60 || Math.abs(dx) < 70) return;
      const key = route();
      if (edge && x0 > window.innerWidth / 2 && dx < -70) {
        // Borde derecho hacia la izquierda: adelante (solo si hay una pantalla a la que avanzar).
        if (!overlayOpen()) history.forward();
        return;
      }
      if (edge && x0 < window.innerWidth / 2 && dx > 70) {
        if (overlayOpen()) return closeTopOverlay();
        if (key === 'hoy') return;
        if (puedeVolver()) history.back();
        else location.hash = SECONDARY.includes(key) ? '#/mas' : '#/hoy';
        return;
      }
      if (overlayOpen()) return;
      const i = PLAN.indexOf(key);
      if (i === -1) return;
      const next = dx < 0 ? PLAN[i + 1] : PLAN[i - 1];
      if (next) location.hash = '#/' + next;
    },
    { passive: true }
  );
}

function setupPullToRefresh() {
  let startY = 0;
  let pullDy = 0;
  let active = false;
  const indicator = h('div', { class: 'ptr' }, icon('refrescar', { size: 22 }));
  document.body.append(indicator);

  document.addEventListener(
    'touchstart',
    (e) => {
      if (window.scrollY <= 0 && !document.querySelector('.sheet-overlay,.chat-overlay,.docview,.action-sheet')) {
        startY = e.touches[0].clientY;
        active = true;
      } else {
        active = false;
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!active) return;
      pullDy = e.touches[0].clientY - startY;
      if (pullDy > 0) {
        indicator.style.transform = 'translateY(' + Math.min(pullDy, 90) + 'px)';
        indicator.classList.add('ptr--visible');
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    () => {
      if (!active) return;
      const dy = pullDy;
      pullDy = 0;
      active = false;
      indicator.style.transform = '';
      indicator.classList.remove('ptr--visible');
      if (dy > 60) {
        indicator.classList.add('ptr--spin');
        setTimeout(() => indicator.classList.remove('ptr--spin'), 1300);
        syncNow();
      }
    },
    { passive: true }
  );
}

function setupGlobalErrors() {
  window.addEventListener('error', (e) => console.error('Error global:', e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => console.error('Promesa rechazada:', e.reason));
}

async function boot() {
  document.getElementById('view').append(h('div', { class: 'loading' }, 'Cargando viaje…'));

  persistStorage();
  await initStore();
  initSync();
  let autoT = null;
  onStatus((st) => {
    if (st.state !== 'ok') return;
    clearTimeout(autoT);
    autoT = setTimeout(() => {
      flushUploads().catch(() => {});
      autoSaveMine().catch(() => {});
    }, 3000);
  });

  const deduped = getDedupeCount();
  if (deduped > 0) toast('Duplicados limpiados: ' + deduped, 'success');

  applyTheme();
  onSetting(() => applyTheme());


  if (SYNC_ENABLED && !currentUser()) {
    renderLoginGate();
  } else {
    showApp();
    checkProfile();
  }
  updateScrolled();

  subscribe(queueRender);
  onFx(() => queueRender());
  startReminderLoop();
  window.addEventListener('online', () => flushUploads().catch(() => {}));
  refreshFx();
  window.addEventListener('online', () => refreshFx());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refreshFx());
  window.addEventListener('hashchange', () => {
    if (gated) return;
    const sameRoute = lastRenderedKey === currentRoute();
    renderChrome();
    if (!sameRoute) window.scrollTo({ top: 0 });
    updateScrolled();
  });
  window.addEventListener('scroll', updateScrolled, { passive: true });
  iniciarIndicadores();
  iniciarPlegado();
  iniciarTabDeslizar();
  iniciarLente();
  iniciarToque();

  let authPendiente = false;
  window.addEventListener('viaje:auth', () => {
    // Varios avisos seguidos se atienden una sola vez.
    if (authPendiente) return;
    authPendiente = true;
    setTimeout(() => (authPendiente = false), 1500);
    if (SYNC_ENABLED && !currentUser()) {
      clearProfile();
      if (!(gated && loginGateActivo)) renderLoginGate(); // si ya está la pantalla de entrada, no la rehagas (se perdería lo escrito)
    } else {
      showApp();
      checkProfile();
    }
  });

  window.addEventListener('online', () => toast('Conexión restablecida', 'success'));
  window.addEventListener('offline', () => toast('Sin conexión: la app sigue funcionando offline', 'info'));

  setupPullToRefresh();
  setupSwipeNav();
  setupGlobalErrors();
  registerServiceWorker();
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('view').textContent = 'Error al iniciar: ' + e.message;
});

// Aviso fijo cuando el administrador está probando la app como otro usuario.
(function bannerVerComo() {
  const quien = verComo();
  if (!quien) return;
  const bar = h(
    'div',
    { class: 'vercomo' },
    h('span', {}, 'Viendo como ' + quien),
    h('button', { type: 'button', onClick: () => { setVerComo(''); location.hash = '#/hoy'; location.reload(); } }, 'Salir')
  );
  document.body.append(bar);
  document.documentElement.classList.add('con-vercomo');
})();
