// Aviso siempre visible del estado de la conexión (la app funciona sin conexión y con ella).
import { h } from '../ui.js';
import { onStatus } from '../sync.js';
import { onViewCleanup } from '../ui.js';

export function connPill() {
  const dot = h('span', { class: 'conn__dot' });
  const txt = h('span', {});
  const el = h('span', { class: 'conn', role: 'status' }, dot, txt);
  let syncState = '';
  const paint = () => {
    const on = navigator.onLine;
    el.classList.toggle('conn--off', !on);
    txt.textContent = !on ? 'Sin conexión · todo disponible' : syncState === 'syncing' ? 'Sincronizando…' : 'En línea · sincronizado';
  };
  const off = onStatus((s) => {
    syncState = s && s.state;
    paint();
  });
  window.addEventListener('online', paint);
  window.addEventListener('offline', paint);
  onViewCleanup(() => {
    off();
    window.removeEventListener('online', paint);
    window.removeEventListener('offline', paint);
  });
  paint();
  return el;
}
