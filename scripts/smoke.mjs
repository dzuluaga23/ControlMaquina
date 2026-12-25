import { chromium } from 'playwright-core'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const BASE = process.env.SMOKE_BASE || 'http://localhost:4173/'
const SHOTS = process.env.SMOKE_SHOTS || 'shots'

await mkdir(SHOTS, { recursive: true })

const integer = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const cop = (value) => {
  const sign = value < 0 ? '-' : ''
  return `${sign}$ ${integer.format(Math.abs(Math.round(value)))}`
}
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())

// La app siembra el cuaderno «Máquina 3» solo en un dispositivo sin datos ni marca previa.
const NOTEBOOK_MARKER = 'mi-maquina:cuaderno-maquina-3-v1'
const NOTEBOOK = {
  works: 54,
  expenses: 18,
  hours: '395,2 h',
  income: 51376000,
  expensesTotal: 10838956,
  balance: 40537044,
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const clean = (text) => text.replace(/\s+/g, ' ').trim()

// Datos de prueba fijos (diciembre de 2026) para que los reportes sean deterministas.
const DATA = {
  work1: {
    date: '2026-12-19',
    editDate: '2026-12-18',
    client: 'Obra Batallón',
    start: '110,1',
    end: '117,7',
    hours: '7,6 h',
    rate: 130000,
    amount: 988000,
    editEnd: '118,7',
    editHours: '8,6 h',
    editAmount: 1118000,
  },
  work2: {
    date: '2026-12-21',
    client: 'Obra Batallón',
    start: '117,7',
    end: '129,9',
    hours: '12,2 h',
    rate: 130000,
    amount: 1586000,
  },
  work3: {
    date: '2026-12-23',
    client: 'Ingeniero Mauricio',
    start: '129,9',
    end: '137,9',
    hours: '8,0 h',
    rate: 125000,
    amount: 1000000,
  },
  expense1: { date: '2026-12-24', category: 'Combustible', amount: 400000, description: 'Tanqueada 1' },
  expense2: { date: '2026-12-23', category: 'Operador', amount: 600000, description: 'Operador semana' },
  withdrawal: { date: '2026-12-25', person: 'Papá', amount: 1500000, note: 'Primer pago' },
}
const TOTALS = {
  income: DATA.work1.editAmount + DATA.work2.amount + DATA.work3.amount, // 3.704.000
  expenses: DATA.expense1.amount + DATA.expense2.amount, // 1.000.000
  withdrawals: DATA.withdrawal.amount, // 1.500.000
  balance: 1204000,
  hours: 28.8,
  // Tras marcar como pagado el trabajo de Ingeniero Mauricio:
  paidIncome: DATA.work3.amount, // 1.000.000
  pendingIncome: DATA.work1.editAmount + DATA.work2.amount, // 2.704.000
  paidCount: 1,
  pendingCount: 2,
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'es-CO',
  timezoneId: 'America/Bogota',
  acceptDownloads: true,
})
const page = await context.newPage()
// El flujo principal parte de datos vacíos: marcamos el cuaderno como ya aplicado
// para que el auto-sembrado no interfiera con los datos fijos de las pruebas.
await context.addInitScript((marker) => {
  try {
    window.localStorage.setItem(marker, '1')
  } catch {
    // sin localStorage
  }
}, NOTEBOOK_MARKER)
const errors = []
const watch = (target) => {
  target.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  target.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
}
watch(page)

const step = async (name, fn) => {
  try {
    await fn()
    console.log(`OK  ${name}`)
  } catch (error) {
    try {
      await page.screenshot({ path: join(SHOTS, 'error.png'), fullPage: true })
    } catch {
      // sin captura
    }
    console.log(`ERR ${name}: ${error.message}`)
    await browser.close()
    process.exit(1)
  }
}

const bodyText = async () => clean(await page.locator('body').innerText())
const expectText = async (text, label = text) => {
  const body = await bodyText()
  assert(body.includes(text), `No se encontró "${label}" en la pantalla`)
}
const nav = async (name) => {
  await page.locator('nav').getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(150)
}
const dialog = () => page.locator('[role="dialog"]')
const waitToast = async (text) => {
  await page.getByRole('status').filter({ hasText: text }).waitFor({ timeout: 6000 })
}
const homeCapital = async () =>
  clean(
    await page
      .locator('section')
      .filter({ hasText: 'Capital de la máquina' })
      .locator('p.num')
      .first()
      .innerText(),
  )
const expectCapital = async (value, where = 'Inicio') => {
  const actual = await homeCapital()
  assert(actual === cop(value), `${where}: capital esperado ${cop(value)}, actual ${actual}`)
}
const dialogNumbers = async () => ({
  total: clean(await dialog().locator('p.num').first().innerText()),
  hours: clean(await dialog().locator('p.num').nth(1).innerText()),
})
const screenshot = async (name, fullPage = true) => {
  await page.screenshot({ path: join(SHOTS, name), fullPage })
}

async function verifyWorkbook(path, scope) {
  const info = await stat(path)
  assert(info.size > 8000, `Excel demasiado pequeño (${info.size} bytes)`)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(path)
  const names = wb.worksheets.map((ws) => ws.name)
  assert(
    JSON.stringify(names) === JSON.stringify(['Resumen', 'Ingresos', 'Gastos', 'Retiros', 'Clientes']),
    `Hojas inesperadas: ${names.join(', ')}`,
  )

  const resumen = wb.getWorksheet('Resumen')
  assert(clean(String(resumen.getCell('A1').value)).includes('Contabilidad — Mi máquina'), 'Título del resumen incorrecto')
  assert(Number(resumen.getCell('B6').value) === TOTALS.income, `Resumen ingresos: ${resumen.getCell('B6').value}`)
  assert(Number(resumen.getCell('B7').value) === TOTALS.paidIncome, `Resumen recaudado: ${resumen.getCell('B7').value}`)
  assert(Number(resumen.getCell('B8').value) === TOTALS.pendingIncome, `Resumen por cobrar: ${resumen.getCell('B8').value}`)
  assert(Number(resumen.getCell('B9').value) === TOTALS.expenses, `Resumen gastos: ${resumen.getCell('B9').value}`)
  assert(Number(resumen.getCell('B10').value) === TOTALS.withdrawals, `Resumen retiros: ${resumen.getCell('B10').value}`)
  assert(Number(resumen.getCell('B11').value) === TOTALS.balance, `Resumen capital: ${resumen.getCell('B11').value}`)
  assert(Number(resumen.getCell('B12').value) === TOTALS.hours, `Resumen horas: ${resumen.getCell('B12').value}`)
  assert(Number(resumen.getCell('B13').value) === 3, `Resumen trabajos: ${resumen.getCell('B13').value}`)

  if (scope === 'month') {
    assert(clean(String(resumen.getCell('A2').value)) === 'Mes: Diciembre 2026', 'Mes del resumen incorrecto')
    assert(String(resumen.getCell('A15').value) === 'Ingresos por cliente', 'Falta título de clientes del mes')
    const monthClients = String(resumen.getCell('A17').value)
    assert(monthClients === 'Obra Batallón', `Primer cliente del resumen: ${monthClients}`)
    assert(Number(resumen.getCell('D17').value) === 2704000, 'Total cliente Obra Batallón incorrecto')
    assert(String(resumen.getCell('A18').value) === 'Ingeniero Mauricio', 'Segundo cliente del resumen incorrecto')
    assert(Number(resumen.getCell('D18').value) === 1000000, 'Total cliente Ingeniero Mauricio incorrecto')
    assert(String(resumen.getCell('A20').value) === 'Gastos por categoría', 'Falta bloque de gastos por categoría')
    assert(String(resumen.getCell('A22').value) === 'Operador', 'Categoría de gasto mayor incorrecta')
    assert(Number(resumen.getCell('C22').value) === 600000, 'Monto Operador incorrecto')
    assert(String(resumen.getCell('A23').value) === 'Combustible', 'Segunda categoría de gasto incorrecta')
    assert(Number(resumen.getCell('C23').value) === 400000, 'Monto Combustible incorrecto')
  } else {
    assert(clean(String(resumen.getCell('A2').value)) === 'Historial completo', 'Alcance del resumen incorrecto')
    assert(String(resumen.getCell('A15').value) === 'Resumen por mes', 'Falta resumen por mes')
    assert(String(resumen.getCell('A17').value) === 'Diciembre 2026', 'Mes del resumen por mes incorrecto')
    assert(Number(resumen.getCell('D17').value) === TOTALS.income, 'Ingresos mensuales incorrectos')
    assert(Number(resumen.getCell('E17').value) === TOTALS.expenses, 'Gastos mensuales incorrectos')
    assert(Number(resumen.getCell('F17').value) === TOTALS.withdrawals, 'Retiros mensuales incorrectos')
    assert(Number(resumen.getCell('G17').value) === TOTALS.balance, 'Balance mensual incorrecto')
    assert(String(resumen.getCell('A18').value) === 'TOTAL', 'Falta total del resumen por mes')
    assert(Number(resumen.getCell('G18').value) === TOTALS.balance, 'Balance total incorrecto')
  }

  const incomes = wb.getWorksheet('Ingresos')
  assert(String(incomes.getCell('A1').value) === 'Fecha', 'Encabezado de Ingresos incorrecto')
  assert(String(incomes.getCell('H1').value) === 'Estado', 'Falta columna Estado en Ingresos')
  assert(String(incomes.getCell('I1').value) === 'Nota', 'La columna Nota debe quedar al final de Ingresos')
  assert(String(incomes.getCell('B2').value) === 'Obra Batallón', 'Primer ingreso debe ser el trabajo editado')
  assert(Number(incomes.getCell('E2').value) === 8.6, `Horas primer ingreso: ${incomes.getCell('E2').value}`)
  assert(Number(incomes.getCell('G2').value) === 1118000, 'Total primer ingreso incorrecto')
  assert(String(incomes.getCell('H2').value) === 'Pendiente', `Estado primer ingreso: ${incomes.getCell('H2').value}`)
  assert(String(incomes.getCell('I2').value) === 'Ajustado', `Nota primer ingreso: ${incomes.getCell('I2').value}`)
  assert(String(incomes.getCell('B3').value) === 'Obra Batallón', 'Segundo ingreso incorrecto')
  assert(String(incomes.getCell('H3').value) === 'Pendiente', `Estado segundo ingreso: ${incomes.getCell('H3').value}`)
  assert(String(incomes.getCell('B4').value) === 'Ingeniero Mauricio', 'Tercer ingreso incorrecto')
  assert(String(incomes.getCell('H4').value) === 'Pagado', `Estado tercer ingreso: ${incomes.getCell('H4').value}`)
  assert(String(incomes.getCell('A5').value) === 'TOTAL', 'Falta total de Ingresos')
  assert(Number(incomes.getCell('E5').value) === TOTALS.hours, 'Horas totales de Ingresos incorrectas')
  assert(Number(incomes.getCell('G5').value) === TOTALS.income, 'Ingresos totales incorrectos')

  const expenses = wb.getWorksheet('Gastos')
  assert(String(expenses.getCell('B2').value) === 'Operador', 'Primer gasto (por fecha) incorrecto')
  assert(Number(expenses.getCell('D2').value) === 600000, 'Monto primer gasto incorrecto')
  assert(String(expenses.getCell('A4').value) === 'TOTAL', 'Falta total de Gastos')
  assert(Number(expenses.getCell('D4').value) === TOTALS.expenses, 'Gastos totales incorrectos')

  const withdrawals = wb.getWorksheet('Retiros')
  assert(String(withdrawals.getCell('B2').value) === 'Papá', 'Retiro incorrecto')
  assert(Number(withdrawals.getCell('D2').value) === TOTALS.withdrawals, 'Monto del retiro incorrecto')
  assert(String(withdrawals.getCell('A3').value) === 'TOTAL', 'Falta total de Retiros')

  const clients = wb.getWorksheet('Clientes')
  assert(String(clients.getCell('E1').value) === 'Por cobrar', 'Falta columna Por cobrar en Clientes')
  assert(String(clients.getCell('A2').value) === 'Obra Batallón', 'Primer cliente incorrecto')
  assert(Number(clients.getCell('B2').value) === 2, 'Trabajos por cliente incorrectos')
  assert(Number(clients.getCell('C2').value) === 20.8, `Horas Obra Batallón: ${clients.getCell('C2').value}`)
  assert(Number(clients.getCell('D2').value) === 2704000, 'Monto Obra Batallón incorrecto')
  assert(Number(clients.getCell('E2').value) === 2704000, 'Por cobrar Obra Batallón incorrecto')
  assert(String(clients.getCell('A3').value) === 'Ingeniero Mauricio', 'Segundo cliente incorrecto')
  assert(Number(clients.getCell('B3').value) === 1, 'Trabajos de Ingeniero Mauricio incorrectos')
  assert(Number(clients.getCell('C3').value) === 8, `Horas Ingeniero Mauricio: ${clients.getCell('C3').value}`)
  assert(Number(clients.getCell('D3').value) === 1000000, 'Monto Ingeniero Mauricio incorrecto')
  assert(Number(clients.getCell('E3').value) === 0, `Por cobrar Ingeniero Mauricio: ${clients.getCell('E3').value}`)
  assert(String(clients.getCell('A4').value) === 'TOTAL', 'Falta total de Clientes')
  assert(Number(clients.getCell('D4').value) === TOTALS.income, 'Total clientes incorrecto')
  assert(Number(clients.getCell('E4').value) === TOTALS.pendingIncome, 'Total por cobrar de clientes incorrecto')
}

async function extractPdfText(path) {
  const data = new Uint8Array(await readFile(path))
  const loadingTask = getDocument({ data, verbosity: 0 })
  const pdf = await loadingTask.promise
  let text = ''
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const pdfPage = await pdf.getPage(pageNumber)
    const content = await pdfPage.getTextContent()
    text += ` ${content.items.map((item) => ('str' in item ? item.str : '')).join(' ')}`
  }
  await loadingTask.destroy()
  return clean(text)
}

// ---------------------------------------------------------------------------
await step('primer uso: carga automática del cuaderno Máquina 3, sin resembrar ni duplicar', async () => {
  const seedContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
  })
  const seedPage = await seedContext.newPage()
  watch(seedPage)
  const seedText = async () => clean(await seedPage.locator('body').innerText())
  const seedCapital = async () =>
    clean(
      await seedPage
        .locator('section')
        .filter({ hasText: 'Capital de la máquina' })
        .locator('p.num')
        .first()
        .innerText(),
    )
  const seedNav = async (name) => {
    await seedPage.locator('nav').getByRole('button', { name, exact: true }).click()
    await seedPage.waitForTimeout(150)
  }
  const seedToast = async (text) => {
    await seedPage.getByRole('status').filter({ hasText: text }).waitFor({ timeout: 6000 })
  }
  const expectSeedHome = async (label) => {
    assert((await seedCapital()) === cop(NOTEBOOK.balance), `${label}: capital incorrecto`)
    const text = await seedText()
    assert(text.includes('MÁQUINA 3'), `${label}: no aparece Máquina 3`)
    assert(text.includes(cop(NOTEBOOK.income)), `${label}: faltan ingresos`)
    assert(text.includes(cop(NOTEBOOK.expensesTotal)), `${label}: faltan gastos`)
    assert(text.includes(NOTEBOOK.hours), `${label}: faltan horas`)
  }

  await seedPage.goto(BASE, { waitUntil: 'networkidle' })
  await seedPage.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
  await expectSeedHome('Auto-carga')
  let text = await seedText()
  assert(text.includes('54 trabajos pendientes'), 'El cuaderno debe iniciar con 54 trabajos pendientes')
  assert(text.includes('Calles con Danilo'), 'No aparecen los clientes del cuaderno en Inicio')
  await seedPage.screenshot({ path: join(SHOTS, '00-cuaderno-inicio.png'), fullPage: true })

  await seedNav('Trabajos')
  text = await seedText()
  assert(text.includes('54 trabajos · 395,2 h'), 'Resumen de trabajos del cuaderno incorrecto')
  assert(text.includes('Por cobrar · 54 pendientes'), 'Los 54 trabajos deben quedar pendientes')
  await seedNav('Gastos')
  text = await seedText()
  assert(text.includes('18 gastos'), 'No se muestran los 18 gastos del cuaderno')
  assert(text.includes(cop(NOTEBOOK.expensesTotal)), 'Total de gastos del cuaderno incorrecto')
  for (const expected of ['Operador Semana 1', 'Tanqueada 3', 'Juan Diego ACPM', 'Cambio de Aceite']) {
    assert(text.includes(expected), `Gastos del cuaderno: falta "${expected}"`)
  }
  await seedPage.screenshot({ path: join(SHOTS, '00-cuaderno-gastos.png'), fullPage: true })

  // Recargar no duplica los registros sembrados.
  await seedNav('Inicio')
  await seedPage.reload({ waitUntil: 'networkidle' })
  await seedPage.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
  await expectSeedHome('Tras recargar')
  assert((await seedText()).includes('54 trabajos pendientes'), 'Tras recargar cambió la cantidad de pendientes')

  // Borrar todo deja el dispositivo vacío y no vuelve a sembrar al recargar.
  await seedPage.getByRole('button', { name: 'Ajustes' }).click()
  await seedPage.getByRole('button', { name: 'Borrar todos los datos' }).click()
  await seedPage.getByRole('button', { name: 'Sí, borrar todo' }).click()
  await seedToast('Datos eliminados')
  await seedPage.getByRole('button', { name: 'Volver' }).click()
  await seedPage.getByText('Capital de la máquina').waitFor()
  assert((await seedCapital()) === cop(0), 'Tras borrar, el capital no quedó en cero')
  await seedPage.reload({ waitUntil: 'networkidle' })
  await seedPage.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
  assert((await seedCapital()) === cop(0), 'Tras recargar, el cuaderno se resembró')
  assert(
    (await seedText()).includes('Cuando registres tu primer trabajo aparecerá aquí'),
    'Tras borrar y recargar, Inicio no está vacío',
  )

  // El botón de Ajustes vuelve a cargar el cuaderno sin duplicarlo.
  await seedPage.getByRole('button', { name: 'Ajustes' }).click()
  await seedPage.getByRole('button', { name: 'Cargar registros del cuaderno' }).click()
  await seedToast('Cuaderno agregado: 54 trabajos y 18 gastos')
  await seedPage.screenshot({ path: join(SHOTS, '00-cuaderno-ajustes.png'), fullPage: true })
  await seedPage.getByRole('button', { name: 'Volver' }).click()
  await seedPage.getByText('Capital de la máquina').waitFor()
  await expectSeedHome('Carga manual')
  await seedPage.getByRole('button', { name: 'Ajustes' }).click()
  await seedPage.getByRole('button', { name: 'Cargar registros del cuaderno' }).click()
  await seedToast('Los registros del cuaderno ya estaban cargados')
  await seedPage.getByRole('button', { name: 'Volver' }).click()
  await seedPage.getByText('Capital de la máquina').waitFor()
  await expectSeedHome('Segunda carga manual')
  assert((await seedText()).includes('54 trabajos pendientes'), 'La carga manual duplicó los trabajos')
  await seedContext.close()
})

await step('carga inicial vacía y manifest PWA', async () => {
  const manifestRes = await fetch(new URL('manifest.webmanifest', BASE))
  assert(manifestRes.ok, `No se pudo leer el manifest (${manifestRes.status})`)
  const manifest = await manifestRes.json()
  assert(manifest.name.includes('Mi Máquina'), `Nombre del manifest: ${manifest.name}`)
  assert(manifest.display === 'standalone', 'El manifest no es standalone')
  assert(manifest.lang === 'es-CO', 'Idioma del manifest incorrecto')
  for (const icon of manifest.icons) {
    const iconRes = await fetch(new URL(icon.src, new URL('manifest.webmanifest', BASE)))
    assert(iconRes.ok, `No se pudo leer el ícono ${icon.src}`)
  }
  const appleRes = await fetch(new URL('apple-touch-icon.png', BASE))
  assert(appleRes.ok, 'No se encontró apple-touch-icon.png')
  const swRes = await fetch(new URL('sw.js', BASE))
  assert(swRes.ok, 'No se encontró el service worker')

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
  await expectText('Cuando registres tu primer trabajo aparecerá aquí')
  await expectCapital(0, 'Inicio vacío')
  await screenshot('01-inicio-vacio.png')
})

// ---------------------------------------------------------------------------
let firstDialog
await step('registrar trabajo 1 con fecha pasada, odómetros y tarifa 130.000', async () => {
  await page.getByRole('button', { name: 'Nuevo trabajo' }).click()
  firstDialog = dialog()
  await firstDialog.waitFor()
  await firstDialog.locator('#work-date').fill(DATA.work1.date)
  const startInput = firstDialog.getByPlaceholder('110,1', { exact: true })
  assert((await startInput.inputValue()) === '', 'El primer odómetro inicial debe empezar vacío')
  await firstDialog.getByPlaceholder('Ej.: Obra Batallón').fill(DATA.work1.client)
  await startInput.fill(DATA.work1.start)
  await firstDialog.getByPlaceholder('117,7', { exact: true }).fill(DATA.work1.end)
  const rateGroup = firstDialog.getByRole('group', { name: 'Tarifa por hora' })
  assert((await rateGroup.getByRole('button').count()) === 2, 'Deben aparecer las dos tarifas')
  const numbers = await dialogNumbers()
  assert(numbers.total === cop(DATA.work1.amount), `Total en vivo: ${numbers.total}`)
  assert(numbers.hours === DATA.work1.hours, `Horas en vivo: ${numbers.hours}`)
  assert((await bodyText()).includes('7,6 h × $ 130.000/h'), 'No se ve el detalle del cálculo')
  await screenshot('02-nuevo-trabajo.png', false)
  await firstDialog.getByRole('button', { name: 'Guardar trabajo' }).click()
  await firstDialog.waitFor({ state: 'detached' })
  await waitToast('Trabajo guardado')
  await expectCapital(DATA.work1.amount, 'Inicio con trabajo 1')
})

await step('registrar trabajo 2 del mismo cliente en otro día con odómetro inicial automático', async () => {
  await page.getByRole('button', { name: 'Nuevo trabajo' }).click()
  const d = dialog()
  await d.waitFor()
  const startInput = d.getByPlaceholder('110,1', { exact: true })
  const clientInput = d.getByPlaceholder('Ej.: Obra Batallón')
  await clientInput.fill('Obra')
  await d.getByRole('button', { name: 'Obra Batallón', exact: true }).click()
  await d.locator('#work-date').fill(DATA.work2.date)
  const autoStart = await startInput.inputValue()
  assert(autoStart === '117,7', `Odómetro inicial automático esperado 117,7; actual ${autoStart}`)
  await startInput.fill(DATA.work2.start)
  await d.getByPlaceholder('117,7', { exact: true }).fill(DATA.work2.end)
  const numbers = await dialogNumbers()
  assert(numbers.total === cop(DATA.work2.amount), `Total trabajo 2: ${numbers.total}`)
  assert(numbers.hours === DATA.work2.hours, `Horas trabajo 2: ${numbers.hours}`)
  assert((await d.innerText()).includes('Tarifa habitual del cliente'), 'No se marca la tarifa habitual')
  await d.getByRole('button', { name: 'Guardar trabajo' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Trabajo guardado')
  await expectCapital(DATA.work1.amount + DATA.work2.amount, 'Inicio con trabajo 2')
})

await step('registrar trabajo 3 de otro cliente con tarifa 125.000', async () => {
  await page.getByRole('button', { name: 'Nuevo trabajo' }).click()
  const d = dialog()
  await d.waitFor()
  await d.getByPlaceholder('Ej.: Obra Batallón').fill(DATA.work3.client)
  await d.locator('#work-date').fill(DATA.work3.date)
  const startInput = d.getByPlaceholder('110,1', { exact: true })
  assert((await startInput.inputValue()) === '129,9', 'Odómetro inicial del trabajo 3 incorrecto')
  await startInput.fill(DATA.work3.start)
  await d.getByPlaceholder('117,7', { exact: true }).fill(DATA.work3.end)
  await d
    .getByRole('group', { name: 'Tarifa por hora' })
    .getByRole('button')
    .filter({ hasText: '125.000' })
    .click()
  const numbers = await dialogNumbers()
  assert(numbers.total === cop(DATA.work3.amount), `Total trabajo 3: ${numbers.total}`)
  assert(numbers.hours === DATA.work3.hours, `Horas trabajo 3: ${numbers.hours}`)
  await d.getByRole('button', { name: 'Guardar trabajo' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Trabajo guardado')
  await expectCapital(TOTALS.income - 130000, 'Inicio con 3 trabajos')
  await expectText('Último odómetro:')
  await screenshot('03-inicio-trabajos.png')
})

await step('validación del formulario: odómetro final menor o igual al inicial', async () => {
  await page.getByRole('button', { name: 'Nuevo trabajo' }).click()
  const d = dialog()
  await d.waitFor()
  await d.getByPlaceholder('Ej.: Obra Batallón').fill('Prueba inválida')
  await d.getByPlaceholder('110,1', { exact: true }).fill('200')
  await d.getByPlaceholder('117,7', { exact: true }).fill('199,5')
  assert(
    (await d.innerText()).includes('El odómetro final debe ser mayor que el inicial.'),
    'No se muestra el error de odómetros',
  )
  await d.getByRole('button', { name: 'Guardar trabajo' }).click()
  await d.waitFor({ timeout: 3000 })
  assert((await bodyText()).includes('El odómetro final debe ser mayor que el inicial.'), 'No bloqueó el guardado inválido')
  await d.getByRole('button', { name: 'Cerrar' }).click()
  await d.waitFor({ state: 'detached' })
  await expectCapital(TOTALS.income - 130000, 'Inicio tras intento inválido')
})

await step('editar trabajo 1: cambiar fecha y odómetro final', async () => {
  await nav('Trabajos')
  const row = page.getByRole('button').filter({ hasText: '110,1 h' }).first()
  await row.waitFor()
  await row.click()
  const d = dialog()
  await d.waitFor()
  assert((await d.locator('#work-date').inputValue()) === DATA.work1.date, 'Fecha original incorrecta al editar')
  await d.locator('#work-date').fill(DATA.work1.editDate)
  await d.getByPlaceholder('117,7', { exact: true }).fill(DATA.work1.editEnd)
  await d.getByPlaceholder('Ej.: finca, obra, observaciones').fill('Ajustado')
  const numbers = await dialogNumbers()
  assert(numbers.total === cop(DATA.work1.editAmount), `Total editado: ${numbers.total}`)
  assert(numbers.hours === DATA.work1.editHours, `Horas editadas: ${numbers.hours}`)
  await screenshot('04-editar-trabajo.png', false)
  await d.getByRole('button', { name: 'Guardar cambios' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Trabajo actualizado')
  const text = await bodyText()
  assert(text.includes('18 dic 2026'), 'La lista no muestra la nueva fecha')
  assert(text.includes(cop(DATA.work1.editAmount)), 'La lista no muestra el nuevo total')
  assert(text.includes('Ajustado'), 'La lista no muestra la nota guardada')
  await screenshot('05-trabajos-lista.png')
  await nav('Inicio')
  await expectCapital(TOTALS.income, 'Inicio tras editar trabajo 1')
})

await step('crear y eliminar un trabajo temporal (y recalcular odómetro inicial al cambiar fecha)', async () => {
  await page.getByRole('button', { name: 'Nuevo trabajo' }).click()
  const d = dialog()
  await d.waitFor()
  const startInput = d.getByPlaceholder('110,1', { exact: true })
  assert((await startInput.inputValue()) === '137,9', 'Odómetro inicial sugerido para hoy incorrecto')
  await d.locator('#work-date').fill('2026-12-20')
  assert(
    (await startInput.inputValue()) === '118,7',
    `Al cambiar la fecha el inicial debe ser 118,7; actual ${await startInput.inputValue()}`,
  )
  await d.getByPlaceholder('Ej.: Obra Batallón').fill('Prueba borrar')
  await startInput.fill('500')
  await d.getByPlaceholder('117,7', { exact: true }).fill('501')
  await d.getByRole('button', { name: 'Guardar trabajo' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Trabajo guardado')
  assert((await homeCapital()) !== cop(TOTALS.income), 'El trabajo temporal no sumó al capital')

  const tempRow = page.getByRole('button').filter({ hasText: 'Prueba borrar' }).first()
  await tempRow.click()
  const editDialog = dialog()
  await editDialog.waitFor()
  await editDialog.getByRole('button', { name: 'Eliminar trabajo' }).click()
  await editDialog.getByRole('button', { name: 'Toca de nuevo para eliminar' }).click()
  await editDialog.waitFor({ state: 'detached' })
  await waitToast('Trabajo eliminado')
  await page.getByText('Prueba borrar').waitFor({ state: 'detached' })
  await expectCapital(TOTALS.income, 'Inicio tras eliminar trabajo temporal')
})

// ---------------------------------------------------------------------------
await step('Clientes agrupa trabajos del mismo cliente y filtra al tocar', async () => {
  await nav('Clientes')
  const text = await bodyText()
  assert(text.includes('Obra Batallón'), 'No aparece Obra Batallón')
  assert(text.includes('2 trabajos · 20,8 h'), 'Resumen de Obra Batallón incorrecto')
  assert(text.includes(cop(2704000)), 'Monto de Obra Batallón incorrecto')
  assert(text.includes('Ingeniero Mauricio'), 'No aparece Ingeniero Mauricio')
  assert(text.includes('1 trabajo · 8,0 h'), 'Resumen de Ingeniero Mauricio incorrecto')
  assert(text.includes(cop(1000000)), 'Monto de Ingeniero Mauricio incorrecto')
  assert(text.includes('$ 130.000/h') && text.includes('$ 125.000/h'), 'No se muestran las tarifas por cliente')
  await screenshot('06-clientes.png')

  await page.getByRole('button').filter({ hasText: 'Obra Batallón' }).first().click()
  const search = page.getByLabel('Buscar cliente')
  await search.waitFor()
  assert((await search.inputValue()) === 'Obra Batallón', 'El filtro de cliente no se aplicó')
  await expectText('2 trabajos · 20,8 h')
  const filtered = await bodyText()
  assert(filtered.includes(cop(1118000)) && filtered.includes(cop(1586000)), 'Faltan los trabajos del cliente filtrado')
  assert(!filtered.includes('Ingeniero Mauricio'), 'El filtro muestra trabajos de otro cliente')
  await screenshot('07-trabajos-filtrados.png')
  await page.getByRole('button', { name: 'Limpiar búsqueda' }).click()
  await expectText('Ingeniero Mauricio')
})

// ---------------------------------------------------------------------------
await step('registrar gasto desde Inicio', async () => {
  await nav('Inicio')
  await page.getByRole('button', { name: 'Nuevo gasto' }).click()
  const d = dialog()
  await d.waitFor()
  await d.locator('#expense-date').fill(DATA.expense1.date)
  await d.locator('input[inputmode="numeric"]').fill(String(DATA.expense1.amount))
  await d.getByPlaceholder('Ej.: Tanqueada 1, operador semana 2').fill(DATA.expense1.description)
  await d.getByRole('button', { name: 'Guardar gasto' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Gasto guardado')
  await expectCapital(TOTALS.income - DATA.expense1.amount, 'Inicio tras gasto 1')
})

await step('registrar segundo gasto de categoría Operador desde Gastos', async () => {
  await nav('Gastos')
  await expectText('Tanqueada 1')
  await page.getByRole('button', { name: 'Nuevo gasto' }).click()
  const d = dialog()
  await d.waitFor()
  await d.getByRole('button', { name: DATA.expense2.category, exact: true }).click()
  await d.locator('#expense-date').fill(DATA.expense2.date)
  await d.locator('input[inputmode="numeric"]').fill(String(DATA.expense2.amount))
  await d.getByPlaceholder('Ej.: Tanqueada 1, operador semana 2').fill(DATA.expense2.description)
  await d.getByRole('button', { name: 'Guardar gasto' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Gasto guardado')

  const text = await bodyText()
  assert(text.includes('2 gastos') && text.includes(cop(TOTALS.expenses)), 'Totales de gastos incorrectos')
  assert(text.includes('Operador') && text.includes('Operador semana'), 'No aparece el gasto de Operador')
  assert(text.includes(DATA.expense2.category) && text.includes(DATA.expense1.category), 'No aparecen las categorías')
  await screenshot('08-gastos.png')
})

await step('registrar retiro / pago de Papá aparte de los gastos', async () => {
  await page.getByRole('button', { name: 'Retiros / pagos' }).click()
  await expectText('Aún no hay retiros')
  await page.getByRole('button', { name: 'Nuevo retiro' }).click()
  const d = dialog()
  await d.waitFor()
  await d.locator('#withdrawal-date').fill(DATA.withdrawal.date)
  await d.getByPlaceholder('Ej.: Papá, Juan, adelanto').fill(DATA.withdrawal.person)
  await d.locator('input[inputmode="numeric"]').fill(String(DATA.withdrawal.amount))
  await d.getByPlaceholder('Ej.: primer pago, semana 2').fill(DATA.withdrawal.note)
  await d.getByRole('button', { name: 'Guardar retiro' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Retiro guardado')

  const text = await bodyText()
  assert(text.includes('Papá') && text.includes('Primer pago'), 'No aparece el retiro')
  assert(text.includes('1 retiro') && text.includes(cop(TOTALS.withdrawals)), 'Total de retiros incorrecto')
  await screenshot('09-retiros.png')

  await nav('Inicio')
  await expectCapital(TOTALS.balance, 'Inicio con gastos y retiros')
  const home = await bodyText()
  assert(home.includes(cop(TOTALS.income)), 'Inicio: faltan ingresos')
  assert(home.includes(cop(TOTALS.expenses)), 'Inicio: faltan gastos')
  assert(home.includes(cop(TOTALS.withdrawals)), 'Inicio: faltan retiros')
  assert(home.includes('28,8 h'), 'Inicio: faltan horas')
  await screenshot('10-inicio-completo.png')
})

// ---------------------------------------------------------------------------
await step('Reportes del mes: totales, clientes y categorías', async () => {
  await nav('Reportes')
  await expectText('Diciembre 2026')
  const text = await bodyText()
  assert(text.includes(cop(TOTALS.income)), 'Reportes: faltan ingresos')
  assert(text.includes(cop(TOTALS.expenses)), 'Reportes: faltan gastos')
  assert(text.includes(cop(TOTALS.withdrawals)), 'Reportes: faltan retiros')
  assert(text.includes(cop(TOTALS.balance)), 'Reportes: falta balance')
  assert(text.includes('3 trabajos · 28,8 h · 2 gastos · 1 retiro'), 'Reportes: resumen de conteos incorrecto')
  assert(text.includes('Obra Batallón') && text.includes('Ingeniero Mauricio'), 'Reportes: faltan clientes')
  assert(text.includes('Combustible') && text.includes('Operador'), 'Reportes: faltan categorías de gasto')
  const reportUpper = text.toUpperCase()
  assert(reportUpper.includes('RECAUDADO') && reportUpper.includes('POR COBRAR'), 'Reportes: faltan recaudado y por cobrar')
  assert(text.includes('3 pendientes de pago'), 'Reportes: faltan pendientes de pago')
  await screenshot('11-reportes.png')
})

// ---------------------------------------------------------------------------
await step('marcar un trabajo como pagado desde el editor y alternar Pendiente/ Pagado con un toque', async () => {
  await nav('Trabajos')
  await page
    .locator('li')
    .filter({ hasText: 'Ingeniero Mauricio' })
    .locator('button')
    .first()
    .click()
  const d = dialog()
  await d.waitFor()
  const paidButton = d.getByRole('button', { name: 'Pagado', exact: true })
  assert(
    (await paidButton.getAttribute('aria-pressed')) === 'false',
    'Un trabajo nuevo debe iniciar como Pendiente',
  )
  await paidButton.click()
  assert(
    (await paidButton.getAttribute('aria-pressed')) === 'true',
    'No se activó el estado Pagado en el editor',
  )
  await screenshot('11b-editar-estado.png', false)
  await d.getByRole('button', { name: 'Guardar cambios' }).click()
  await d.waitFor({ state: 'detached' })
  await waitToast('Trabajo actualizado')

  const worksText = await bodyText()
  assert(worksText.includes('Por cobrar · 2 pendientes'), 'El resumen de Trabajos no refleja 2 pendientes')
  assert(worksText.includes(cop(TOTALS.pendingIncome)), 'El resumen de Trabajos no muestra el valor por cobrar')
  assert(worksText.includes('Pagado'), 'La lista de Trabajos no muestra el estado Pagado')
  await screenshot('11c-trabajos-estado.png')

  await nav('Inicio')
  await expectCapital(TOTALS.balance, 'Inicio tras marcar pagado (el capital no debe cambiar)')
  let home = await bodyText()
  assert(home.includes('2 trabajos pendientes'), 'Inicio no muestra los 2 trabajos pendientes')
  assert(home.includes('Pagado'), 'Inicio no muestra el estado Pagado en recientes')

  await page
    .getByRole('button', { name: 'Pendiente: marcar como pagado (Obra Batallón, 2026-12-21)' })
    .click()
  await waitToast('Trabajo marcado como pagado')
  await expectCapital(TOTALS.balance, 'Inicio tras alternar pago rápido')
  home = await bodyText()
  assert(home.includes('1 trabajo pendiente'), 'Inicio no actualizó los pendientes tras el toque')

  await page
    .getByRole('button', { name: 'Pagado: marcar como pendiente (Obra Batallón, 2026-12-21)' })
    .click()
  await waitToast('Trabajo marcado como pendiente')
  await expectCapital(TOTALS.balance, 'Inicio tras devolver a pendiente')
  home = await bodyText()
  assert(home.includes('2 trabajos pendientes'), 'Inicio no volvió a 2 pendientes')
  await screenshot('11d-inicio-pendientes.png')
})

let invoicePath
await step('crear cuenta de cobro en PDF por cliente con trabajos seleccionados', async () => {
  await nav('Clientes')
  const clientsText = await bodyText()
  assert(
    clientsText.includes(`Por cobrar ${cop(TOTALS.pendingIncome)}`),
    'Clientes no muestra el valor por cobrar de Obra Batallón',
  )
  assert(clientsText.includes('Al día'), 'Clientes no muestra a Ingeniero Mauricio al día')
  await screenshot('11e-clientes-cobro.png')

  await page.getByRole('button', { name: 'Cuenta de cobro de Obra Batallón' }).click()
  const d = dialog()
  await d.waitFor()
  const checks = d.getByRole('checkbox')
  assert((await checks.count()) === 2, 'La cuenta de cobro debe listar los 2 trabajos del cliente')
  assert(
    (await checks.nth(0).getAttribute('aria-checked')) === 'true' &&
      (await checks.nth(1).getAttribute('aria-checked')) === 'true',
    'Los trabajos pendientes deben venir seleccionados por defecto',
  )
  assert(
    clean(await d.innerText()).includes('2 trabajos · 20,8 h'),
    'El resumen inicial de la cuenta de cobro es incorrecto',
  )

  const skipped = d.getByRole('checkbox').filter({ hasText: '12,2 h' })
  await skipped.click()
  assert(
    (await skipped.getAttribute('aria-checked')) === 'false',
    'No se pudo desmarcar el trabajo',
  )
  const selectionText = clean(await d.innerText())
  assert(selectionText.includes('1 trabajo · 8,6 h'), 'El resumen tras desmarcar es incorrecto')
  assert(
    selectionText.includes(cop(DATA.work1.editAmount)),
    'El total tras desmarcar un trabajo es incorrecto',
  )

  await d.locator('#invoice-number').fill('CC-2026-001')
  await d.locator('#invoice-date').fill('2026-12-25')
  await d.locator('#invoice-client-doc').fill('900.123.456-7')
  await d.locator('#invoice-issuer-name').fill('Juan Pérez')
  await d.locator('#invoice-issuer-id').fill('1.023.456.789')
  await d.locator('#invoice-issuer-phone').fill('300 123 4567')
  await d
    .locator('#invoice-issuer-payment')
    .fill('Nequi 300 123 4567 · Bancolombia Ahorros 123-456789-01')
  await d.locator('#invoice-observations').fill('Pago contra entrega. Gracias.')
  await screenshot('11f-cuenta-cobro-form.png', false)

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    d.getByRole('button', { name: 'Generar cuenta de cobro (PDF)' }).click(),
  ])
  const pdfName = download.suggestedFilename()
  assert(
    pdfName === 'Cuenta-de-cobro-obra-batallon-2026-12-25.pdf',
    `Nombre del PDF: ${pdfName}`,
  )
  invoicePath = join(SHOTS, 'cuenta-cobro.pdf')
  await download.saveAs(invoicePath)
  await d.waitFor({ state: 'detached' })
  await waitToast('Cuenta de cobro descargada')

  const pdf = await extractPdfText(invoicePath)
  for (const expected of [
    'CUENTA DE COBRO',
    'No. CC-2026-001',
    'Obra Batallón',
    'Juan Pérez',
    '1.023.456.789',
    '300 123 4567',
    '900.123.456-7',
    'Nequi 300 123 4567',
    'Ajustado',
    '8,6 h',
    'TOTAL A PAGAR',
    cop(DATA.work1.editAmount),
    'Pago contra entrega. Gracias.',
    'Página 1 de 1',
  ]) {
    assert(pdf.includes(expected), `El PDF no contiene "${expected}"`)
  }
  assert(!pdf.includes(cop(DATA.work2.amount)), 'El PDF incluyó el trabajo desmarcado (total)')
  assert(!pdf.includes('12,2 h'), 'El PDF incluyó el trabajo desmarcado (horas)')
  assert(!pdf.includes('Ingeniero Mauricio'), 'El PDF incluyó un cliente distinto')
  await screenshot('11g-clientes-post-cobro.png')

  // Al reabrir: los pendientes se eligen por defecto y se recuerdan emisor y documento.
  await page.getByRole('button', { name: 'Cuenta de cobro de Obra Batallón' }).click()
  const again = dialog()
  await again.waitFor()
  assert(
    (await again.locator('#invoice-client-doc').inputValue()) === '900.123.456-7',
    'No se recordó el documento del cliente',
  )
  assert(
    (await again.locator('button[aria-expanded]').getAttribute('aria-expanded')) === 'false',
    'Los datos del emisor deben quedar guardados y colapsados',
  )
  assert(clean(await again.innerText()).includes('Juan Pérez'), 'No se muestran los datos del emisor guardados')
  const againChecks = again.getByRole('checkbox')
  assert(
    (await againChecks.count()) === 2 &&
      (await againChecks.nth(0).getAttribute('aria-checked')) === 'true' &&
      (await againChecks.nth(1).getAttribute('aria-checked')) === 'true',
    'Al reabrir deben marcarse los trabajos pendientes por defecto',
  )
  await again.getByRole('button', { name: 'Cerrar' }).click()
  await again.waitFor({ state: 'detached' })

  // Si todos los trabajos del cliente están pagados, se marcan todos por defecto.
  await page.getByRole('button', { name: 'Cuenta de cobro de Ingeniero Mauricio' }).click()
  const paidClient = dialog()
  await paidClient.waitFor()
  const paidChecks = paidClient.getByRole('checkbox')
  assert(
    (await paidChecks.count()) === 1 &&
      (await paidChecks.first().getAttribute('aria-checked')) === 'true',
    'Si no hay trabajos pendientes deben marcarse todos por defecto',
  )
  assert(
    clean(await paidClient.innerText()).includes(cop(DATA.work3.amount)),
    'La cuenta de cobro de Ingeniero Mauricio debe sumar su trabajo',
  )
  await paidClient.getByRole('button', { name: 'Cerrar' }).click()
  await paidClient.waitFor({ state: 'detached' })
  await nav('Reportes')
})

let backupPath
await step('exportar Excel del mes y validar el libro generado', async () => {
  await nav('Reportes')
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Exportar este mes a Excel' }).click(),
  ])
  const name = download.suggestedFilename()
  assert(name === 'Contabilidad-mi-maquina-2026-12.xlsx', `Nombre del Excel mensual: ${name}`)
  const path = join(SHOTS, 'excel-mes.xlsx')
  await download.saveAs(path)
  await waitToast('Excel descargado')
  await verifyWorkbook(path, 'month')
})

await step('exportar todo el historial a Excel y validar', async () => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Exportar todo a Excel' }).click(),
  ])
  const name = download.suggestedFilename()
  assert(
    /^Contabilidad-mi-maquina-completo-\d{4}-\d{2}-\d{2}\.xlsx$/.test(name),
    `Nombre del Excel completo: ${name}`,
  )
  const path = join(SHOTS, 'excel-completo.xlsx')
  await download.saveAs(path)
  await waitToast('Excel descargado')
  await verifyWorkbook(path, 'all')
})

// ---------------------------------------------------------------------------
await step('descargar respaldo JSON desde el aviso de Inicio y validarlo', async () => {
  await nav('Inicio')
  await expectText('Aún no has respaldado tus datos')
  await screenshot('12-inicio-aviso-respaldo.png')
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Respaldar', exact: true }).click(),
  ])
  const name = download.suggestedFilename()
  assert(/^Respaldo-mi-maquina-\d{4}-\d{2}-\d{2}\.json$/.test(name), `Nombre del respaldo: ${name}`)
  backupPath = join(SHOTS, 'respaldo-prueba.json')
  await download.saveAs(backupPath)
  await waitToast('Respaldo descargado')
  await page.getByText('Aún no has respaldado tus datos').waitFor({ state: 'detached' })

  const backup = JSON.parse(await readFile(backupPath, 'utf8'))
  assert(backup.app === 'mi-maquina' && backup.version === 1, 'Cabecera del respaldo incorrecta')
  assert(backup.works.length === 3, `Trabajos en respaldo: ${backup.works.length}`)
  assert(backup.expenses.length === 2, `Gastos en respaldo: ${backup.expenses.length}`)
  assert(backup.withdrawals.length === 1, `Retiros en respaldo: ${backup.withdrawals.length}`)
  const income = backup.works.reduce((sum, work) => sum + work.amount, 0)
  const expenses = backup.expenses.reduce((sum, item) => sum + item.amount, 0)
  const withdrawals = backup.withdrawals.reduce((sum, item) => sum + item.amount, 0)
  assert(income === TOTALS.income && expenses === TOTALS.expenses && withdrawals === TOTALS.withdrawals, 'Totales del respaldo incorrectos')
  assert(backup.settings.machineName === 'Mi máquina', 'Configuración del respaldo incorrecta')
  assert(backup.settings.issuer.name === 'Juan Pérez' && backup.settings.issuer.idNumber === '1.023.456.789', 'Datos del emisor ausentes en el respaldo')
  assert(backup.settings.clientDocs['obra batallón'] === '900.123.456-7', 'Documento del cliente ausente en el respaldo')
  assert(backup.works.filter((work) => work.status === 'paid').length === 1, 'Estados pagados incorrectos en el respaldo')
  assert(backup.works.filter((work) => work.status === 'pending').length === 2, 'Estados pendientes incorrectos en el respaldo')
  assert(backup.works.find((work) => work.client === 'Ingeniero Mauricio')?.status === 'paid', 'El trabajo de Ingeniero Mauricio debe estar pagado en el respaldo')
  assert(typeof backup.exportedAt === 'string', 'Falta exportedAt en el respaldo')
})

await step('Ajustes: borrar todos los datos', async () => {
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expectText('Último respaldo:')
  await screenshot('13-ajustes.png')
  await page.getByRole('button', { name: 'Borrar todos los datos' }).click()
  await page.getByRole('button', { name: 'Sí, borrar todo' }).click()
  await waitToast('Datos eliminados')
  await expectText('No hay datos para borrar.')
  await page.getByRole('button', { name: 'Volver' }).click()
  await page.getByText('Capital de la máquina').waitFor()
  await expectCapital(0, 'Inicio tras borrar datos')
  await expectText('Cuando registres tu primer trabajo aparecerá aquí')
})

await step('restaurar el respaldo descargado y recuperar todos los datos', async () => {
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type="file"]').setInputFiles(backupPath)
  const sheet = dialog()
  await sheet.waitFor()
  const dialogText = clean(await sheet.innerText())
  assert(dialogText.includes('Restaurar respaldo'), 'No se abrió la confirmación de restauración')
  assert(dialogText.includes('Trabajos 3') && dialogText.includes('Gastos 2') && dialogText.includes('Retiros 1'), 'Resumen del respaldo a restaurar incorrecto')
  await screenshot('14-restaurar.png', false)
  await sheet.getByRole('button', { name: 'Sí, restaurar respaldo' }).click()
  await sheet.waitFor({ state: 'detached' })
  await waitToast('Respaldo restaurado')
  await page.getByRole('button', { name: 'Volver' }).click()
  await page.getByText('Capital de la máquina').waitFor()
  await expectCapital(TOTALS.balance, 'Inicio tras restaurar')
  const text = await bodyText()
  assert(text.includes('Obra Batallón') && text.includes('Ingeniero Mauricio'), 'No se recuperaron los trabajos')
  await screenshot('15-inicio-restaurado.png')
  await nav('Trabajos')
  await expectText('Ajustado', 'nota del trabajo restaurado')
  const restoredWorks = await bodyText()
  assert(restoredWorks.includes('Por cobrar · 2 pendientes'), 'No se recuperaron los pendientes al restaurar')
  assert(restoredWorks.includes('Pagado'), 'No se recuperó el trabajo pagado al restaurar')
  await nav('Inicio')
})

await step('Ajustes: renombrar la máquina y guardar', async () => {
  await page.getByRole('button', { name: 'Ajustes' }).click()
  const nameInput = page.getByPlaceholder('Ej.: Retroexcavadora')
  await nameInput.fill('Retro 320')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await waitToast('Cambios guardados')
  await page.getByRole('button', { name: 'Volver' }).click()
  await page.getByText('Capital de la máquina').waitFor()
  await expectText('RETRO 320', 'nombre de la máquina en Inicio')
  await expectCapital(TOTALS.balance, 'Inicio tras renombrar')
})

await step('persistencia al recargar', async () => {
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
  await expectCapital(TOTALS.balance, 'Inicio tras recargar')
  await expectText('RETRO 320', 'nombre de la máquina tras recargar')
  const text = await bodyText()
  assert(text.includes('Obra Batallón') && text.includes('Ingeniero Mauricio'), 'No persistieron los últimos trabajos')

  await nav('Clientes')
  await page.getByRole('button', { name: 'Cuenta de cobro de Obra Batallón' }).click()
  const reloadDialog = dialog()
  await reloadDialog.waitFor()
  assert(
    (await reloadDialog.locator('#invoice-client-doc').inputValue()) === '900.123.456-7',
    'No persistió el documento del cliente tras recargar',
  )
  assert(
    (await reloadDialog.locator('button[aria-expanded]').getAttribute('aria-expanded')) === 'false',
    'No persistieron los datos del emisor tras recargar',
  )
  assert(clean(await reloadDialog.innerText()).includes('Juan Pérez'), 'No persistió el emisor tras recargar')
  await reloadDialog.getByRole('button', { name: 'Cerrar' }).click()
  await reloadDialog.waitFor({ state: 'detached' })
  await nav('Inicio')
})

await step('funciona sin internet (service worker)', async () => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForTimeout(500)
  await context.setOffline(true)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
    await expectCapital(TOTALS.balance, 'Inicio sin conexión')
    await expectText('RETRO 320', 'nombre de la máquina sin conexión')
    await screenshot('16-offline.png')
  } finally {
    await context.setOffline(false)
  }
})

await step('vista de escritorio', async () => {
  const desktopContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
  })
  const desktop = await desktopContext.newPage()
  watch(desktop)
  await desktop.goto(BASE, { waitUntil: 'networkidle' })
  await desktop.getByText('Capital de la máquina').waitFor({ timeout: 15000 })
  await desktop.screenshot({ path: join(SHOTS, '17-escritorio.png') })
  await desktopContext.close()
})

await step('sin errores de consola', async () => {
  assert(errors.length === 0, `Errores de consola:\n${errors.join('\n')}`)
})

console.log('ERRORES:', errors.length ? errors : 'ninguno')
console.log('Smoke completo OK')
await browser.close()
