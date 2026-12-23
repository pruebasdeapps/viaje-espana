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
│  ├─ config.js            # Supabase y monedas
│  ├─ db.js, store.js      # IndexedDB y estado local
│  ├─ sync.js              # Cliente REST de Supabase + auth
│  ├─ weather.js           # Tiempo con Open-Meteo
│  ├─ split.js, fx.js      # Reparto de gastos y tipo de cambio
│  └─ modules/             # Una pantalla por archivo
├─ supabase/               # SQL, migraciones y funciones (entrar, acceso, admin-usuarios, tipo-cambio)
├─ tests/                  # Pruebas con Node
└─ vendor/                 # Librerías incluidas (sin CDN)
```

## Probar en local

Los módulos ES y el Service Worker necesitan un servidor (no abrir el archivo directo):

```bash
python3 -m http.server 8123
```

Abre `http://localhost:8123`. Pruebas: `node tests/split.test.mjs`, `node tests/wx.test.mjs` y `node tests/seguridad.test.mjs`.

## Puesta en marcha en Supabase (una sola vez)

1. **SQL:** en *SQL Editor* ejecuta `supabase/setup_completo.sql` y sigue su cabecera para crear
   al administrador (la última orden devuelve su código de acceso).
2. **Funciones** (CLI de Supabase, desde la carpeta del proyecto):
   ```bash
   supabase login
   supabase link --project-ref <ref-del-proyecto>
   supabase functions deploy entrar --no-verify-jwt
   supabase functions deploy acceso
   supabase functions deploy admin-usuarios
   supabase functions deploy tipo-cambio --no-verify-jwt
   ```
3. Pon la URL del proyecto y la clave publicable en `js/config.js`, y la dirección de la app en
   `js/theme-boot.js` y en `ORIGENES` de las funciones.
4. **Auth → Sign In / Providers → Email:** desactiva *Allow new users to sign up*.
5. Cada persona entra con su nombre, su contraseña y, la primera vez en cada móvil, su código.

Sin configurar Supabase la app funciona igual en modo **solo local**.

## Seguridad

El repositorio y la web son públicos: **nada de lo que protege los datos depende de que el código sea secreto**.
Todo lo decide el servidor; lo que oculta la app es solo comodidad.

**Entrar**
- Hacen falta tres cosas: contraseña, móvil autorizado (con el código personal) y sesión viva en el servidor.
  Vale para todos, también para el administrador (`private.acceso_ok()`). Con la contraseña sola no se ve nada.
- Se entra por nombre con la función `entrar`: el navegador no recibe correos ni sabe quién es el administrador.
- Intentos limitados y contados antes de comprobar (sirve también contra peticiones en paralelo):
  8 por persona y conexión y 30 por conexión cada 15 min, 40 por persona y hora; códigos, 5 cada 15 min y 20 al día.
- Contraseñas nuevas de 10 caracteres o más. Para cambiar la propia hay que saber la actual, y se cierran las demás sesiones.
- *Cerrar sesión* anula la sesión en el servidor y borra del móvil el viaje y los archivos. Si el administrador
  revoca un móvil o cambia la contraseña de alguien, la app también los borra al volver a conectarse
  (salvo que queden cambios sin subir).

**Datos**
- RLS en todas las tablas y permisos mínimos: la API no puede borrar filas ni tocar perfiles, móviles o códigos.
  Lo que se cree en el futuro nace cerrado.
- El servidor impone colecciones conocidas, 64 KB por registro, dueño real y fecha no futura. Las reservas y hoteles solo
  los cambia el administrador; los demás solo marcan su check-in. Notas: solo su dueño. Presupuestos: su dueño,
  la persona a la que pertenecen y el administrador.
- `private.historial` guarda 180 días cómo estaba cada registro antes de cada cambio, para poder recuperarlo.
- Archivos: almacén privado, 25 MB, solo PDF, pases e imágenes; los borra quien los subió o el administrador.

**Navegador**
- CSP estricta sin scripts en línea (en `vercel.json` y repetida en `index.html`), HSTS, anti-iframe, `nosniff`.
- Fuera de su dirección oficial (p. ej. GitHub Pages) la app no arranca: redirige a la buena.
- Solo se abren enlaces `https`, `http`, `tel` y `mailto`.

**Límites conocidos**
- Cualquier miembro autorizado puede leer todos los *gastos* por la API, aunque la app solo le enseñe los suyos:
  los saldos se calculan en cada móvil y necesitan todos los importes.
- Quien tenga un móvil autorizado **desbloqueado** ve lo mismo que su dueño. Remedio: revocarlo en
  *Configuración → Familia y accesos → Móviles autorizados*.
- Los nombres de pila de la familia aparecen en el código y en la pantalla de entrada.

**Comprobarlo:** `node tests/seguridad.test.mjs`. El 23/12/2026 se buscaron claves en todo el historial y en todas las
ramas: no apareció ninguna.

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
