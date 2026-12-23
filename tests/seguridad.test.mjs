// Comprobaciones de seguridad del código. Ejecutar: node tests/seguridad.test.mjs
import assert from 'node:assert';
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const lee = (f) => readFileSync(join(raiz, f), 'utf8');
const js = (d) => readdirSync(join(raiz, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? js(d + '/' + e.name) : e.name.endsWith('.js') ? [d + '/' + e.name] : []));
let n = 0;
const prueba = (nombre, fn) => { fn(); n++; console.log('ok - ' + nombre); };

prueba('la CSP de index.html es la misma que la de vercel.json', () => {
  const cab = JSON.parse(lee('vercel.json')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  const meta = lee('index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const sin = cab.split('; ').filter((d) => !/^(frame-ancestors|upgrade-insecure)/.test(d)).join('; ');
  assert.equal(meta, sin);
  assert.match(cab, /script-src 'self';/);
  assert.match(cab, /frame-ancestors 'none'/);
});

prueba('index.html no tiene scripts en línea', () => {
  for (const m of lee('index.html').matchAll(/<script([^>]*)>([^<]*)<\/script>/g)) assert.ok(/src=/.test(m[1]) && !m[2].trim());
  assert.ok(!/\son[a-z]+=/i.test(lee('index.html')));
});

prueba('no aparecen formas nuevas de meter HTML o ejecutar texto', () => {
  const permitidos = { 'js/ui.js': 1, 'js/icons.js': 1, 'js/wxicons.js': 1, 'js/docviewer.js': 1, 'js/modules/hoy.js': 2, 'js/modules/gastos.js': 1 };
  for (const f of js('js')) {
    const t = lee(f);
    assert.ok((t.match(/\.innerHTML\s*=/g) || []).length <= (permitidos[f] || 0), f + ': innerHTML nuevo; usa h() o revisa que no lleve datos de usuario');
    assert.ok(!/\beval\(|new Function\(|document\.write|insertAdjacentHTML|outerHTML\s*=/.test(t), f);
  }
});

prueba('no hay claves ni datos privados en los archivos publicados', () => {
  const malo = /sb_secret_[A-Za-z0-9]|\bsk-[A-Za-z0-9]{16,}|eyJhbGci[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|\bgh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
  for (const f of execSync('git ls-files', { cwd: raiz, encoding: 'utf8' }).split('\n').filter((x) => /\.(m?js|ts|json|html|sql|md|css|webmanifest)$/.test(x) && !x.startsWith('vendor/'))) assert.ok(!malo.test(lee(f)), f);
});

prueba('la entrada no usa correos ni pide el token directamente', () => {
  assert.ok(!/grant_type=password/.test(js('js').map(lee).join('\n')));
});

console.log(n + ' pruebas OK');
