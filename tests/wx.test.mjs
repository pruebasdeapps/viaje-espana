import assert from 'node:assert/strict';
import { wxKind } from '../js/wxicons.js';
const t = (name, v, esperado) => { assert.equal(wxKind(v), esperado, name); console.log('OK', name); };
// Lima, 29°: el «peor código del día» era llovizna, pero casi no llovió → no debe salir lluvia.
t('Lima 29° sin lluvia medida', { horas: 11, precip: 0, nubes: 55, codigos: [3, 51, 3], temp: 29 }, 'parcial');
t('Lima 29° con 0,1 mm', { horas: 11, precip: 0.1, nubes: 30, codigos: [51], temp: 29 }, 'casi');
t('Llovizna real fría', { horas: 11, precip: 1.5, nubes: 95, codigos: [53], temp: 8 }, 'llovizna');
t('Chubasco con claros', { horas: 11, precip: 6, nubes: 60, codigos: [80], temp: 22 }, 'lluvia-sol');
t('Lluvia fuerte', { horas: 4, precip: 14, nubes: 100, codigos: [65], temp: 12 }, 'lluvia-fuerte');
t('Tormenta', { horas: 4, precip: 3, nubes: 100, codigos: [95], temp: 24 }, 'tormenta');
t('Nieve a 0°', { horas: 11, precip: 3, nubes: 100, codigos: [73], temp: 0 }, 'nieve');
t('«Nieve» a 9° es lluvia', { horas: 11, precip: 8, nubes: 100, codigos: [73], temp: 9 }, 'lluvia');
t('Aguanieve a 4°', { horas: 11, precip: 3, nubes: 100, codigos: [71], temp: 4 }, 'aguanieve');
t('Niebla', { horas: 11, precip: 0, nubes: 100, codigos: [45, 45, 48], temp: 3 }, 'niebla');
t('Día despejado', { horas: 11, precip: 0, nubes: 5, codigos: [0], temp: 26 }, 'despejado');
t('Noche despejada', { horas: 3, precip: 0, nubes: 5, codigos: [0], temp: 15, noche: true }, 'noche');
t('Noche con nubes', { horas: 3, precip: 0, nubes: 60, codigos: [2], temp: 15, noche: true }, 'noche-parcial');
t('Tarde despejada', { horas: 3, precip: 0, nubes: 5, codigos: [0], temp: 20, tarde: true }, 'atardecer');
t('Nublado', { horas: 11, precip: 0, nubes: 90, codigos: [3], temp: 10 }, 'nublado');
