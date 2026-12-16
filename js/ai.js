import { CONFIG, SYNC_ENABLED } from './config.js';
import { ensureFreshSession } from './sync.js';
import { deviceToken } from './device.js';

async function callAI(messages) {
  let serverError = '';
  if (SYNC_ENABLED) {
    const token = await ensureFreshSession();
    if (token) {
      try {
        const res = await fetch(CONFIG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/ai', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + token,
            apikey: CONFIG.supabaseAnonKey,
            'x-device-token': deviceToken(),
          },
          body: JSON.stringify({ messages }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.text) return data.text;
          serverError = 'respuesta vacía';
        } else {
          const data = await res.json().catch(() => ({}));
          serverError = data.error || 'HTTP ' + res.status;
        }
      } catch (e) {
        serverError = navigator.onLine ? e.message || 'sin respuesta' : 'sin conexión';
      }
    }
  }

  // Por seguridad la clave de IA vive solo en el servidor (función «ai» de Supabase).
  throw new Error(serverError ? 'Papacito no está disponible (' + serverError + ').' : 'Papacito necesita la función «ai» desplegada en Supabase.');
}

export async function askChat(query) {
  return callAI([
    { role: 'system', content: 'Eres "Papacito", un asistente de viajes amable, breve y útil. Respondes en español.' },
    { role: 'user', content: query },
  ]);
}

export async function chat(messages) {
  return callAI(messages);
}

export async function suggestChecklist(context) {
  const prompt =
    'Eres un asistente de viajes. El usuario viaja por: ' +
    (context.cities || 'España, Italia, Francia') +
    '. Es invierno (febrero). Ya tiene en su equipaje: ' +
    (context.have || 'nada') +
    '. Sugiere 8 ítems concretos de equipaje que falten (ropa por capas, calzado cómodo, documentos, tecnología, salud, abrigo impermeable). Responde SOLO una lista JSON de strings, por ejemplo: ["item1","item2"].';

  const text = await callAI([
    { role: 'system', content: 'Respondes únicamente con JSON válido.' },
    { role: 'user', content: prompt },
  ]);
  const match = text.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      const arr = JSON.parse(match[0]);
      if (Array.isArray(arr)) return arr;
    } catch (_) {
      /* seguir al fallback */
    }
  }
  return text
    .split('\n')
    .map((s) => s.replace(/^\d+[.)]\s*/, '').replace(/^-\s*/, '').replace(/^["']|["']$/g, '').trim())
    .filter(Boolean);
}
