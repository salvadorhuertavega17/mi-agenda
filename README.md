# Mi Agenda

App web instalable (PWA) para iPhone que junta **finanzas personales, calendario y hábitos**.
Es 100 % gratuita: sin servidor, sin base de datos de pago y sin cuentas. Los datos viven en el propio dispositivo (IndexedDB).

👉 Para publicarla e instalarla en el iPhone, sigue **[GUIA.md](GUIA.md)**.

## Funciones

- **Hoy:** eventos del día (y el siguiente), hábitos pendientes, gasto del mes y progreso del ahorro.
- **Finanzas:** registro rápido (importe + categoría y se guarda solo), presupuestos con aviso al 80 % y al 100 %, objetivo de ahorro, gastos/ingresos fijos que se apuntan solos, gráficas y exportación a CSV.
- **Calendario:** vistas de día, semana y mes, tipos de evento con color, eventos que se repiten y exportación `.ics` con avisos.
- **Hábitos:** diarios, semanales («3 veces por semana») o automáticos («no gastar en caprichos»), con rachas, porcentaje de cumplimiento y mapa de calor.
- **Ajustes:** PIN de 4 dígitos, copia de seguridad JSON (exportar/importar), datos de ejemplo y modo claro/oscuro automático.

## Estructura

```
index.html            Contenedor de la app y barra de pestañas
manifest.json         Datos de la PWA (nombre, iconos, colores)
sw.js                 Service worker: funcionamiento sin conexión
css/base.css          Variables, modo claro/oscuro, zonas seguras (notch)
css/components.css    Componentes con aspecto iOS
js/app.js             Arranque, navegación y botón "+"
js/db.js              Acceso a IndexedDB
js/utils.js           Fechas, dinero, ids, descargas
js/ui.js              Hojas modales, avisos, anillos, barras
js/pin.js             Bloqueo por PIN
js/backup.js          Copia JSON y CSV
js/ics.js             Archivos de calendario .ics
js/seed.js            Datos iniciales y de ejemplo
js/data/*.js          Lógica de cada módulo (sin interfaz)
js/views/*.js         Pantallas: hoy, finanzas, calendario, hábitos, ajustes
vendor/               Chart.js 4.4.7 (local, para que funcione sin conexión)
icons/                Iconos de la app
```

## Modelo de datos (IndexedDB `mi-agenda`)

Importes en **céntimos** (enteros) y fechas como texto `AAAA-MM-DD`.

| Almacén | Campos |
|---|---|
| `settings` | `key`, `value` (objetivo de ahorro, huella (hash) del PIN, última copia…) |
| `categories` | `id, kind, name, emoji, color, budget, order, archived` |
| `transactions` | `id, kind, amount, categoryId, date, note, recurringId, isSample, createdAt` |
| `recurring` | `id, kind, amount, categoryId, note, dayOfMonth, startMonth, endMonth, lastGenerated, active` |
| `eventTypes` | `id, name, emoji, color, alarm, order` |
| `events` | `id, title, typeId, date, allDay, start, end, location, notes, repeat{days, until}, exceptions[], alarm` |
| `habits` | `id, name, emoji, color, frequency, weeklyTarget, auto{type, categoryId}, order, archived, createdOn` |
| `habitLogs` | `id (habitId_fecha), habitId, date` |

## Probar en el ordenador

Hace falta servirla por `http://localhost` (los módulos y el service worker no funcionan abriendo el archivo con doble clic). Por ejemplo:

```
python3 -m http.server 8080
```

y abrir `http://localhost:8080`.
