# Viaje a España — PWA offline

Aplicación web progresiva (PWA) para organizar el viaje familiar. Funciona **sin conexión**,
guarda todo en el dispositivo (IndexedDB) y **sincroniza entre teléfonos** con Supabase.
Se publica en Vercel desde la rama `main`.

## Pantallas

Barra inferior: **Inicio · Plan · Añadir · Gastos · Más**.

| Pantalla | Para qué sirve |
|---|---|
| Inicio | Resumen del día: agenda, entradas de hoy, tiempo y avisos |
| Plan | Itinerario por día, Lugares (por ciudad) y Mapa de rutas (abre Google Maps) |
| Gastos | Gastos compartidos, saldos, reembolsos, resumen, presupuesto personal e informe PDF |
| Más → Mis entradas y billetes (Cartera) | Entradas y billetes a pantalla completa, también sin conexión |
| Más → Hacer el check-in | Vuelos pendientes de check-in, con enlace a la aerolínea |
| Más → Seguro | Póliza y teléfono de asistencia 24 h |
| Más → Reservas y alojamientos | Vuelos, trenes, hoteles, alquiler de auto y otros documentos |
| Más → Frases útiles | Inglés e italiano, sin conexión |
| Más → Recordatorios | Avisos automáticos (vuelos, check-in, actividades) y recordatorios personales; sirven también para «comprar X antes del viaje». Se pasan al calendario del móvil con alarma |
| Más → Notas | Notas privadas: cada persona ve solo las suyas |
| Más → Recursos | Enlaces y teléfonos útiles (solo administrador) |
| Más → Configuración / Mi perfil | Viaje, familia, sincronización, monedas, exportar/importar y tema |

La búsqueda (lupa de la barra superior) cubre itinerario, lugares, gastos, reservas, hospedaje, notas y recursos.

## Estructura

```
├─ index.html              # Shell de la app
├─ manifest.webmanifest    # Metadatos PWA
├─ sw.js                   # Service Worker (caché offline; sube CACHE al cambiar archivos de la app)
├─ vercel.json             # Cabeceras de seguridad y CSP
├─ css/                    # Estilos
├─ js/
│  ├─ app.js               # Arranque, router por hash, navegación
│  ├─ config.js            # Supabase, monedas y colecciones
│  ├─ db.js, store.js      # IndexedDB y estado local
│  ├─ sync.js              # Cliente REST de Supabase + auth
│  ├─ weather.js           # Tiempo con Open-Meteo
│  ├─ split.js, fx.js      # Reparto de gastos y tipo de cambio
│  └─ modules/             # Una pantalla por archivo
├─ supabase/               # SQL, migraciones y funciones (acceso, admin-usuarios, tipo-cambio)
├─ tests/                  # Pruebas con Node
└─ vendor/                 # Librerías incluidas (sin CDN)
```

## Probar en local

Los módulos ES y el Service Worker necesitan un servidor (no abrir el archivo directo):

```bash
python3 -m http.server 8123
```

Abre `http://localhost:8123`. Pruebas: `node tests/split.test.mjs` y `node tests/wx.test.mjs`.

## Puesta en marcha en Supabase (una sola vez)

1. **SQL:** en *SQL Editor* ejecuta `supabase/setup_completo.sql`
   (tablas, perfiles, códigos de acceso, dispositivos y permisos solo para miembros).
2. **Funciones** (CLI de Supabase, desde la carpeta del proyecto):
   ```bash
   supabase login
   supabase link --project-ref <ref-del-proyecto>
   supabase functions deploy admin-usuarios
   supabase functions deploy acceso
   supabase functions deploy tipo-cambio --no-verify-jwt
   ```
3. Pega la URL del proyecto y la clave `anon public` en `js/config.js`.
4. **Auth → Sign In / Providers → Email:** desactiva *Allow new users to sign up*.
5. Entra con la cuenta de administrador y, en **Configuración → Familia y accesos**:
   genera tu código de acceso, autoriza tu móvil y crea los perfiles de la familia
   (el código de cada uno solo lo ve el administrador).
6. Cada persona: toca su nombre → contraseña → la primera vez en cada móvil, su código.

Sin configurar Supabase la app funciona igual en modo **solo local**.

### Seguridad

- **Acceso:** solo entran los perfiles creados por el administrador (registro público desactivado).
  Contraseñas de 8 caracteres o más, guardadas con hash por Supabase Auth. Cada móvil debe
  autorizarse con un código personal; 5 fallos → bloqueo de 15 minutos; el administrador puede revocar móviles.
- **Base de datos:** RLS activo en todas las tablas y en el bucket privado `entradas`
  (archivos de hasta 25 MB, enlaces firmados de 5 minutos). `access_codes` y `access_attempts`
  no tienen políticas: solo las funciones del servidor las leen.
- **Claves:** el navegador solo tiene la clave pública (`sb_publishable_…`). La de servicio vive en Supabase.
  No hay secretos en el repositorio ni en su historial; `.gitignore` excluye `.env*`, `*.key` y `*.local.js`.
- **Servidor:** las funciones validan y limitan lo que reciben, aceptan peticiones solo desde la app
  (CORS restringido a producción, sus vistas previas y localhost; más orígenes con el secreto
  `ORIGENES_PERMITIDOS`) y no devuelven detalles internos en los errores.
- **Navegador:** CSP estricta sin scripts en línea, HTTPS forzado (HSTS), anti-iframe, `nosniff`,
  política de referrer y de recursos entre orígenes en `vercel.json`. Si se añade un servicio
  externo, hay que permitir su dominio en `connect-src`. No se usan cookies, así que no aplica CSRF.
- **Dependencias:** librerías incluidas en `vendor/` (pdf.js 4.10, jsPDF 4.2, Leaflet 1.9.4, fflate, bwip-js).
  Al actualizarlas, comprobar sus avisos de seguridad.
- **Pendiente en el panel de Supabase:** activar *Leaked password protection* (Auth → Providers → Email)
  y, si alguna vez se usó, revocar la clave de DeepSeek.

## Tiempo

Datos de [Open-Meteo](https://open-meteo.com) (abierto, sin clave): previsión de 16 días,
temperatura actual y geocodificación de ciudades. Cada consulta se guarda **10 minutos**
(`CACHE_MS` en `js/weather.js`); sin conexión se usa el último dato guardado.

## Documentos, pases y PDF sin conexión

- Los **.pkpass** (tarjetas de embarque, entradas) se leen dentro de la app y se muestran
  con su código QR/PDF417/Aztec listo para escanear, sin internet.
- Los **PDF** se ven completos, página a página, con zoom.
- En **Reservas → Sin conexión** se descargan todos los archivos al móvil; además,
  cada persona guarda automáticamente los suyos al sincronizar.
- Los archivos compartidos desde otras apps (*Compartir → Viaje*) llegan a **Archivos recibidos**,
  donde se decide si son entrada, reserva, seguro o recibo.

## Gastos compartidos

Gastos · Saldos · Resumen. Reparto a partes iguales, por partes o por importes,
reembolsos («Marcar como pagado»), ingresos y tipo de cambio guardado en cada gasto.
El informe PDF se genera en el móvil, sin servidor.

## Mapas

La app no descarga mapas: guarda las coordenadas y abre **Google Maps**. Para tener mapas sin conexión:
Google Maps → tu perfil → **Mapas sin conexión** → **Seleccionar mapa propio**, y descarga la zona.

## Publicar

Cada merge a `main` se despliega solo en Vercel; las demás ramas generan una vista previa.
La app **debe** servirse por HTTPS para que el Service Worker y la instalación funcionen.
Al cambiar archivos de la app, sube la versión de `CACHE` en `sw.js` para que los móviles
con la app instalada recojan los cambios.

## Instalar en el móvil

- **iPhone:** abre la URL en **Safari** → **Compartir** → **Añadir a pantalla de inicio**.
- **Android/Chrome:** aparece un aviso de instalación.

iOS puede borrar el almacenamiento de una PWA poco usada: antes de viajar, haz
**Configuración → Exportar** (respaldo JSON).

## Monedas

La moneda base y las tasas se editan en **Configuración → Editar tasas de cambio**
(valores iniciales en `js/config.js`). `rates` es cuántas unidades de esa moneda
equivalen a 1 unidad de la moneda base.
