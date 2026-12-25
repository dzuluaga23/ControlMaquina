import { chromium } from 'playwright-core'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import ExcelJS from 'exceljs'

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
  assert(Number(resumen.getCell('B7').value) === TOTALS.expenses, `Resumen gastos: ${resumen.getCell('B7').value}`)
  assert(Number(resumen.getCell('B8').value) === TOTALS.withdrawals, `Resumen retiros: ${resumen.getCell('B8').value}`)
  assert(Number(resumen.getCell('B9').value) === TOTALS.balance, `Resumen capital: ${resumen.getCell('B9').value}`)
  assert(Number(resumen.getCell('B10').value) === TOTALS.hours, `Resumen horas: ${resumen.getCell('B10').value}`)
  assert(Number(resumen.getCell('B11').value) === 3, `Resumen trabajos: ${resumen.getCell('B11').value}`)

  if (scope === 'month') {
    assert(clean(String(resumen.getCell('A2').value)) === 'Mes: Diciembre 2026', 'Mes del resumen incorrecto')
    const monthClients = String(resumen.getCell('A16').value)
    assert(monthClients === 'Obra Batallón', `Primer cliente del resumen: ${monthClients}`)
    assert(Number(resumen.getCell('D16').value) === 2704000, 'Total cliente Obra Batallón incorrecto')
    assert(String(resumen.getCell('A19').value) === 'Gastos por categoría', 'Falta bloque de gastos por categoría')
    assert(String(resumen.getCell('A21').value) === 'Operador', 'Categoría de gasto mayor incorrecta')
    assert(Number(resumen.getCell('C21').value) === 600000, 'Monto Operador incorrecto')
    assert(String(resumen.getCell('A22').value) === 'Combustible', 'Segunda categoría de gasto incorrecta')
    assert(Number(resumen.getCell('C22').value) === 400000, 'Monto Combustible incorrecto')
  } else {
    assert(clean(String(resumen.getCell('A2').value)) === 'Historial completo', 'Alcance del resumen incorrecto')
    assert(String(resumen.getCell('A14').value) === 'Resumen por mes', 'Falta resumen por mes')
    assert(String(resumen.getCell('A16').value) === 'Diciembre 2026', 'Mes del resumen por mes incorrecto')
    assert(Number(resumen.getCell('D16').value) === TOTALS.income, 'Ingresos mensuales incorrectos')
    assert(Number(resumen.getCell('E16').value) === TOTALS.expenses, 'Gastos mensuales incorrectos')
    assert(Number(resumen.getCell('F16').value) === TOTALS.withdrawals, 'Retiros mensuales incorrectos')
    assert(Number(resumen.getCell('G16').value) === TOTALS.balance, 'Balance mensual incorrecto')
  }

  const incomes = wb.getWorksheet('Ingresos')
  assert(String(incomes.getCell('A1').value) === 'Fecha', 'Encabezado de Ingresos incorrecto')
  assert(String(incomes.getCell('B2').value) === 'Obra Batallón', 'Primer ingreso debe ser el trabajo editado')
  assert(Number(incomes.getCell('E2').value) === 8.6, `Horas primer ingreso: ${incomes.getCell('E2').value}`)
  assert(Number(incomes.getCell('G2').value) === 1118000, 'Total primer ingreso incorrecto')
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
  assert(String(clients.getCell('A2').value) === 'Obra Batallón', 'Primer cliente incorrecto')
  assert(Number(clients.getCell('B2').value) === 2, 'Trabajos por cliente incorrectos')
  assert(Number(clients.getCell('C2').value) === 20.8, `Horas Obra Batallón: ${clients.getCell('C2').value}`)
  assert(Number(clients.getCell('D2').value) === 2704000, 'Monto Obra Batallón incorrecto')
  assert(String(clients.getCell('A3').value) === 'Ingeniero Mauricio', 'Segundo cliente incorrecto')
  assert(String(clients.getCell('A4').value) === 'TOTAL', 'Falta total de Clientes')
  assert(Number(clients.getCell('D4').value) === TOTALS.income, 'Total clientes incorrecto')
}

// ---------------------------------------------------------------------------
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
  await screenshot('11-reportes.png')
})

let backupPath
await step('exportar Excel del mes y validar el libro generado', async () => {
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
