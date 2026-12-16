# Viaje a España — PWA offline

Aplicación web progresiva (PWA) para organizar el viaje familiar. Funciona **sin conexión**,
guarda todo en el dispositivo (IndexedDB) y permite **sincronizar entre teléfonos** con Supabase.

## Módulos

| Módulo | Para qué sirve |
|---|---|
| 🗓️ Itinerario | Actividades por día con hora, lugar, costo y botón a Google Maps |
| 📍 Lugares | Restaurantes y sitios agrupados por ciudad, con valoración y deep link a Maps |
| 💶 Gastos | Registro de gastos con conversión de moneda (EUR/PEN) |
| 📄 Reservas | Vuelos, hoteles, seguros y documentos con referencia y enlace |
| 🧳 Equipaje | Checklist con progreso, categorías y responsable |
| 📝 Notas | Notas privadas: cada persona ve solo las suyas |
| 🔗 Recursos | Enlaces útiles (Renfe, AEMET, museos…) |
| ⚙️ Ajustes | Cuenta, sincronización, exportar/importar y borrar datos |

## Estructura

```
Viaje/
├─ index.html              # Shell de la app
├─ manifest.webmanifest    # Metadatos PWA (nombre, íconos, colores)
├─ sw.js                   # Service Worker: cachea la app para uso offline
├─ css/styles.css          # Estilos (modo claro/oscuro, móvil primero)
├─ js/
│  ├─ app.js               # Arranque, router por hash, navegación
│  ├─ config.js            # ← CONFIGURA AQUÍ Supabase y monedas
│  ├─ db.js                # IndexedDB
│  ├─ store.js             # Estado local + exportar/importar
│  ├─ sync.js              # Cliente REST de Supabase + auth
│  ├─ ui.js                # Componentes y modales
│  ├─ seed.js              # Datos de ejemplo
│  └─ modules/             # Un módulo por funcionalidad
├─ icons/                  # Íconos PNG (192/512/maskable/apple)
└─ supabase/schema.sql     # Tabla y políticas (RLS)
```

## 1. Probar en local

Los módulos ES y el Service Worker necesitan un servidor (no abrir el archivo directo).

```powershell
cd C:\Users\sebastian.canal\Desktop\Viaje
python -m http.server 8123
```

Abre `http://localhost:8123`.

## 2. Activar sincronización (Supabase)

1. Crea un proyecto gratis en https://supabase.com.
2. En **SQL Editor**, pega y ejecuta el contenido de `supabase/schema.sql`.
3. En **Project Settings → API** copia:
   - `Project URL`
   - `anon public` key
4. Pega ambos valores en `js/config.js`:

```js
export const CONFIG = {
  ...
  supabaseUrl: 'https://xxxx.supabase.co',
  supabaseAnonKey: 'eyJhbGciOi...',
};
```

5. (Opcional) En **Authentication → Providers → Email**, desactiva
   "Confirm email" si quieres que la familia entre sin verificar correo.
6. Abre la app → **Ajustes → Crear cuenta**. Cada miembro entra con su
   correo y contraseña y todos ven el mismo viaje.

> Sin configurar Supabase la app funciona igual en modo **solo local**.

## 2b. Puesta en marcha en Supabase (una sola vez)

1. **SQL:** en *SQL Editor* pega y ejecuta `supabase/setup_completo.sql`
   (tablas, perfiles, códigos de acceso, dispositivos y permisos solo para miembros).
2. **Funciones** (con la CLI de Supabase, desde la carpeta del proyecto):
   ```bash
   supabase login
   supabase link --project-ref rcpdyrhskvtliiuobvar
   supabase functions deploy admin-usuarios
   supabase functions deploy acceso
   supabase functions deploy tipo-cambio --no-verify-jwt
   supabase functions deploy ai
   supabase secrets set DEEPSEEK_API_KEY=sk-...     # para Papacito
   ```
3. **Auth → Sign In / Providers → Email:** desactiva *Allow new users to sign up*.
4. Entra en la app con tu cuenta (Sebastian) y confirma que eres el admin.
5. **Configuración → Familia y accesos:**
   - Genera tu propio código de acceso y autoriza tu móvil.
   - Toca *Crear* en Claudia, Marcela, Leonor y Roberto: pon su contraseña y
     apunta el **código de acceso** que aparece (solo lo ve el admin).
   - *Descargar códigos (.local.json)* guarda una copia en tu ordenador
     (está en `.gitignore`, no se sube).
6. Cada persona: toca su nombre → contraseña → la primera vez en cada móvil, su código.

### Seguridad

- Solo los perfiles creados por el admin pueden entrar (registro público desactivado).
- Cada móvil debe autorizarse con el código personal; la base de datos rechaza
  peticiones de móviles no autorizados aunque tengan la contraseña.
- 5 intentos fallidos de código → bloqueo de 15 minutos. El admin puede revocar móviles.
- Cabeceras de seguridad en `vercel.json` (CSP estricta, anti-iframe, HSTS…).
- Ninguna clave secreta en el navegador: la de IA y la de servicio viven en Supabase.

## Documentos, pases y PDF sin conexión

- Los **.pkpass** (tarjetas de embarque, entradas) se leen dentro de la app: se
  muestran con su código QR/PDF417/Aztec listo para escanear, sin internet.
- Los **PDF** se ven completos, página a página, con zoom.
- En **Reservas → Sin conexión** se descargan todos los archivos al móvil; además,
  cada persona guarda automáticamente los suyos al sincronizar.

## Gastos compartidos

Gastos · Saldos · Resumen. Reparto a partes iguales, por partes o por importes,
reembolsos («Marcar como pagado»), ingresos y tipo de cambio guardado en cada gasto.
Pruebas del cálculo: `node tests/split.test.mjs`.

## 3. Publicar en GitHub Pages

```powershell
cd C:\Users\sebastian.canal\Desktop\Viaje
git init
git add .
git commit -m "App de viaje PWA"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

Luego en GitHub: **Settings → Pages → Source: Deploy from a branch → main / (root)**.
La URL será `https://TU_USUARIO.github.io/TU_REPO/`.

> Importante: la app **debe** servirse por HTTPS para que el Service Worker y la
> instalación funcionen. GitHub Pages ya lo hace.

## 4. Instalar en iPhone

1. Abre la URL **en Safari** (obligatorio).
2. Botón **Compartir** → **Añadir a pantalla de inicio**.
3. Se abre a pantalla completa con su ícono.

En Android/Chrome aparece un aviso de instalación automático.

## 5. Mapas sin conexión

La app **no descarga tiles de Google** (no está permitido). En su lugar guarda
coordenadas y abre el **Google Maps nativo** con el botón 🗺️. Google Maps sí
permite mapas offline:

1. Google Maps → tu perfil → **Mapas sin conexión** → **Seleccionar mapa propio**.
2. Encuadra la zona (p. ej. Madrid, Barcelona, Sevilla) y descarga.
3. Al tocar 🗺️ en la app, la navegación funciona aunque no tengas datos.

## Advertencias en iOS

- iOS puede borrar el almacenamiento de una PWA poco usada. Por eso existe
  **Ajustes → Exportar** (respaldo JSON). Hazlo antes de volar.
- Las notificaciones push solo funcionan desde iOS 16.4+ y no son necesarias aquí.
- Usa Safari para instalar; Chrome en iOS no permite añadir a pantalla de inicio.

## Cómo modificar monedas o tipo de cambio

Edita `js/config.js`:

```js
baseCurrency: 'EUR',
rates: { EUR: 1, USD: 1.08, COP: 4300, GBP: 0.85 },
```

`rates` es cuántas unidades de esa moneda equivalen a 1 unidad de `baseCurrency`.
