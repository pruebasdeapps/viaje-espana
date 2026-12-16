// Identificador secreto de este dispositivo. Se genera una vez y se envía en cada
// petición (cabecera x-device-token); el servidor solo guarda su hash.
const KEY = 'viaje.device';

export function deviceToken() {
  try {
    let t = localStorage.getItem(KEY);
    if (!t || t.length < 32) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      t = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      localStorage.setItem(KEY, t);
    }
    return t;
  } catch (_) {
    return '';
  }
}

export function deviceName() {
  const ua = navigator.userAgent || '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Dispositivo';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, br].filter(Boolean).join(' · ');
}
