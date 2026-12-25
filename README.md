# Mi Máquina — Control de ingresos y gastos

App web instalable (PWA) para llevar la contabilidad de una máquina que trabaja por horas.
Reemplaza el cuaderno: registras el odómetro inicial y final, la app calcula las horas y el total,
y separa los **gastos** de los **retiros o pagos**.

**Abrir la app:** https://dzuluaga23.github.io/ControlMaquina/

## Qué hace

- **Trabajos**: cliente u obra, fecha editable, odómetro inicial y final, tarifa por hora, estado
  de cobro y nota. Las horas se calculan con `final − inicial` y el total con `horas × tarifa`
  (redondeado a pesos).
- **Pendiente / Pagado**: cada trabajo se puede marcar como **Pendiente** o **Pagado** con un
  toque desde la lista (Inicio o Trabajos) o desde el editor. Al crear un trabajo queda pendiente.
  El estado no cambia el capital; sirve para saber cuánto falta por cobrar.
- **Tarifas por hora**: dos tarifas configurables (por defecto **$125.000** y **$130.000**).
  Se elige una en cada trabajo y la app recuerda la última tarifa usada con cada cliente.
- **Fecha flexible**: cada trabajo, gasto o retiro tiene su fecha. Si se te pasó un día, lo
  registras después con la fecha real; el odómetro inicial se propone con el último trabajo
  anterior a esa fecha y lo puedes cambiar.
- **Mismo cliente en varios días**: un cliente u obra puede tener todos los trabajos que quieras.
  Se agrupan automáticamente en **Clientes** (trabajos, horas, total, por cobrar y última tarifa).
- **Gastos**: combustible, operador, mantenimiento, repuestos, lavada, almacén y otros, con
  categoría, monto, detalle y fecha. Se pueden filtrar por mes.
- **Retiros / pagos**: plata que sale para socios o trabajadores (Papá, Juan, adelantos, etc.).
  Van aparte de los gastos de la máquina y se restan del capital por separado.
- **Inicio**: capital de la máquina (`ingresos − gastos − retiros`), resumen del mes, valor
  **por cobrar**, últimos trabajos y recordatorio de respaldo.
- **Cuenta de cobro en PDF**: desde **Clientes**, toca **Cuenta de cobro** en un cliente para
  generar un PDF con los trabajos que elijas (por defecto vienen marcados los pendientes). Incluye
  número, fecha, documento del cliente, datos del emisor (nombre, CC/NIT, teléfono y datos de
  pago), observaciones y firmas. El emisor y el documento de cada cliente se recuerdan en el
  dispositivo para la próxima vez. El PDF se comparte o se descarga según el celular.
- **Reportes**: totales del mes por cliente y por categoría de gasto, con **Recaudado** y
  **Por cobrar**.
- **Excel**: exporta el mes o todo el historial a un archivo `.xlsx` con hojas **Resumen,
  Ingresos, Gastos, Retiros y Clientes**. Incluye estado de cobro (columna **Estado**) y valor
  **Por cobrar** por cliente.
- **Respaldos**: descarga todo en un archivo `.json` y restáuralo cuando cambies de teléfono o
  borres los datos del navegador.
- **Sin internet**: la app queda instalada y funciona sin conexión.

## Registros del cuaderno «Máquina 3»

La app incluye los datos transcritos de las fotos del cuaderno: **54 trabajos** (semanas del
05/10/2026 al 12/12/2026) y **18 gastos** (incluidos los pagos al operador de las semanas 1 a 6).

- **Carga automática**: en un dispositivo sin datos y sin haber cargado antes el cuaderno, los
  registros se cargan solos al abrir la app por primera vez. Si después borras todos los datos,
  no se vuelven a cargar solos.
- **Carga manual**: en **Ajustes → Registros del cuaderno (Máquina 3)** está el botón
  **Cargar registros del cuaderno**. Agrega solo los registros que falten, sin borrar ni duplicar
  los que ya tengas (útil si ya usabas la app o si restauraste un respaldo anterior).
- **Supuestos** (todo se puede editar después en la app):
  - Tarifa de **$130.000/h** en todos los trabajos, porque la libreta solo anota las horas.
  - Todos los trabajos quedan **Pendientes** de cobro; no se registraron retiros.
  - Las horas se calculan con los odómetros; el único cambio respecto a la libreta es el
    07/10/2026 (`144,5 → 151,1` = 6,6 h frente a 6,7 h anotadas), con nota en el trabajo.
  - La libreta de gastos no trae fechas: se estimaron según el calendario de las semanas del
    operador y el periodo del cuaderno. Son fechas editables.
  - Se normalizaron nombres de clientes (sin el prefijo «T.» y unificando variantes como
    «Calles con Danilo» o «Ingeniero Mauricio»).
- **Totales iniciales**: ingresos **$51.376.000**, gastos **$10.838.956**, retiros **$0**,
  capital **$40.537.044** y **395,2 h** trabajadas.

## Dónde están los datos

Todo se guarda **solo en tu dispositivo** (IndexedDB del navegador), sin cuentas, sin servidor y
sin costos. Nadie más ve tu información.

Como los datos viven en el teléfono, **haz respaldos con frecuencia**: en Inicio aparece un aviso
cuando llevas 7 días sin respaldar (o si nunca lo has hecho). El respaldo `.json` es el archivo
que permite recuperar todo; el Excel es para revisar, imprimir o compartir.

> Si borras los datos del navegador, desinstalas la app o cambias de teléfono sin tener un
> respaldo, los datos no se pueden recuperar (solo se recargan los registros base del cuaderno
> «Máquina 3» como en un primer uso).

## Instalarla en el celular

- **Android (Chrome)**: abre la página, toca el menú ⋮ y elige **Instalar app** o **Agregar a
  pantalla principal**.
- **iPhone (Safari)**: abre la página, toca **Compartir** y elige **Agregar a pantalla de inicio**.
- **Computador**: en Chrome/Edge aparece el ícono de instalar en la barra de direcciones.

La primera vez necesita internet para cargar; después abre y funciona sin conexión.

## Cómo se calcula

- Horas: `redondear2(odómetro final − odómetro inicial)`, con coma decimal (`110,1` → `117,7` = `7,6 h`).
- Total del trabajo: `redondear(horas × tarifa por hora)`.
- Capital de la máquina: `ingresos − gastos − retiros`.
- **Recaudado**: suma de trabajos marcados como **Pagado**. **Por cobrar**: suma de trabajos
  **Pendientes**. Ambos suman los ingresos; la cuenta de cobro incluye los trabajos que elijas.
- Los respaldos antiguos (sin estado de cobro) se restauran con los trabajos como pendientes.
- Se aceptan odómetros con hasta dos decimales. La app avisa si un trabajo pasa de 24 horas en un
  día o si el odómetro inicial es menor que el final del trabajo anterior.

## Desarrollo

Requisitos: Node 22+ y npm.

```bash
npm install
npm run dev        # servidor de desarrollo
npm run test       # pruebas de la lógica de cálculo, reportes y respaldos
npm run build      # verifica tipos y genera dist/
npm run preview    # sirve dist/ localmente (http://localhost:4173)
npm run smoke      # prueba de humo con Chrome (requiere npm run preview activo)
npm run icons      # regenera íconos en public/
```

Prueba de humo contra la versión publicada:

```powershell
$env:SMOKE_BASE = "https://dzuluaga23.github.io/ControlMaquina/"
$env:SMOKE_SHOTS = "shots-prod"
npm run smoke
```

### Publicación

El repositorio incluye `.github/workflows/deploy.yml`: cada push a `main` ejecuta las pruebas,
construye con `base = /ControlMaquina/` y publica en GitHub Pages. La URL publicada es
https://dzuluaga23.github.io/ControlMaquina/.

## Tecnología

React 19, TypeScript, Vite 8, Tailwind CSS v4, `vite-plugin-pwa` (Workbox), Dexie (IndexedDB),
ExcelJS, jsPDF (carga diferida para la cuenta de cobro) y lucide-react. `pdfjs-dist` se usa solo
en las pruebas para verificar el texto del PDF. Sin backend.
