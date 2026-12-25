import type { Workbook, Worksheet } from 'exceljs'
import {
  aggregateMonths,
  categoryTotals,
  clientSummaries,
  compareWorksAsc,
  computeTotals,
  dataForMonth,
} from './calc'
import { WORK_STATUS_LABELS } from './constants'
import { formatDateTime, formatMonthLabel, slugify, todayISO } from './format'
import type { AppData, Expense, Withdrawal, Work } from './types'

export type ExportScope = { kind: 'all' } | { kind: 'month'; month: string }

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const CURRENCY_FMT = '"$" #,##0;[Red]-"$" #,##0'
const HOURS_FMT = '0.0#'
const ODOMETER_FMT = '0.0#'
const DATE_FMT = 'dd/mm/yyyy'

const BG_HEADER = 'FF111827'
const BG_TOTAL = 'FFFEF3C7'
const BG_ZEBRA = 'FFF8FAFC'
const LINE_SOFT = 'FFE2E8F0'
const TXT_MUTED = 'FF64748B'
const TXT_AMBER = 'FFB45309'
const TXT_DARK = 'FF0F172A'

type ExcelJsModule = typeof import('exceljs')

async function loadExcelJs(): Promise<ExcelJsModule> {
  const imported = (await import('exceljs')) as ExcelJsModule & { default?: ExcelJsModule }
  if (imported && typeof imported.Workbook === 'function') return imported
  if (imported?.default && typeof imported.default.Workbook === 'function') return imported.default
  throw new Error('No se pudo cargar el generador de Excel.')
}

export function excelFileName(machineName: string, scope: ExportScope): string {
  const slug = slugify(machineName) || 'mi-maquina'
  const suffix = scope.kind === 'all' ? `completo-${todayISO()}` : scope.month
  return `Contabilidad-${slug}-${suffix}.xlsx`
}

function solid(argb: string) {
  return { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } }
}

function excelDate(dateISO: string): Date {
  const [year, month, day] = dateISO.split('-').map(Number)
  return new Date(year, month - 1, day, 12, 0, 0)
}

function ascByDate<T extends { date: string; createdAt: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
}

function styleHeader(ws: Worksheet, row: number, colCount: number) {
  for (let col = 1; col <= colCount; col += 1) {
    const cell = ws.getCell(row, col)
    cell.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } }
    cell.fill = solid(BG_HEADER)
    cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : 'center', wrapText: true }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFF59E0B' } } }
  }
  ws.getRow(row).height = 24
}

function styleZebra(ws: Worksheet, row: number, colCount: number, index: number) {
  for (let col = 1; col <= colCount; col += 1) {
    const cell = ws.getCell(row, col)
    cell.border = { bottom: { style: 'hair', color: { argb: LINE_SOFT } } }
    if (index % 2 === 1) cell.fill = solid(BG_ZEBRA)
  }
}

function styleTotal(ws: Worksheet, row: number, colCount: number) {
  for (let col = 1; col <= colCount; col += 1) {
    const cell = ws.getCell(row, col)
    cell.font = { bold: true, color: { argb: TXT_DARK } }
    cell.fill = solid(BG_TOTAL)
    cell.border = { top: { style: 'thin', color: { argb: 'FFF59E0B' } } }
  }
  ws.getRow(row).height = 22
}

function addIncomeSheet(wb: Workbook, works: Work[]) {
  const ws = wb.addWorksheet('Ingresos', { views: [{ state: 'frozen', ySplit: 1 }] })
  const headers: Array<[string, number]> = [
    ['Fecha', 13],
    ['Cliente', 28],
    ['Odómetro inicial', 16],
    ['Odómetro final', 16],
    ['Horas', 10],
    ['Tarifa / hora', 15],
    ['Total', 16],
    ['Estado', 13],
    ['Nota', 34],
  ]
  headers.forEach(([text, width], index) => {
    ws.getColumn(index + 1).width = width
    ws.getCell(1, index + 1).value = text
  })
  styleHeader(ws, 1, headers.length)

  const sorted = [...works].sort(compareWorksAsc)
  let row = 2
  sorted.forEach((work, index) => {
    ws.getCell(row, 1).value = excelDate(work.date)
    ws.getCell(row, 2).value = work.client
    ws.getCell(row, 3).value = work.odometerStart
    ws.getCell(row, 4).value = work.odometerEnd
    ws.getCell(row, 5).value = work.hours
    ws.getCell(row, 6).value = work.rate
    ws.getCell(row, 7).value = work.amount
    ws.getCell(row, 8).value =
      work.status === 'paid' ? WORK_STATUS_LABELS.paid : WORK_STATUS_LABELS.pending
    ws.getCell(row, 9).value = work.note ?? ''
    ws.getCell(row, 1).numFmt = DATE_FMT
    ws.getCell(row, 3).numFmt = ODOMETER_FMT
    ws.getCell(row, 4).numFmt = ODOMETER_FMT
    ws.getCell(row, 5).numFmt = HOURS_FMT
    ws.getCell(row, 6).numFmt = CURRENCY_FMT
    ws.getCell(row, 7).numFmt = CURRENCY_FMT
    ws.getCell(row, 8).alignment = { vertical: 'middle', horizontal: 'center' }
    ws.getCell(row, 9).alignment = { vertical: 'middle', wrapText: true }
    styleZebra(ws, row, headers.length, index)
    row += 1
  })

  if (sorted.length === 0) {
    ws.getCell(row, 1).value = 'Sin registros en este periodo.'
    ws.mergeCells(row, 1, row, headers.length)
    ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
  } else {
    const totals = computeTotals(sorted, [], [])
    ws.getCell(row, 1).value = 'TOTAL'
    ws.getCell(row, 5).value = totals.hours
    ws.getCell(row, 5).numFmt = HOURS_FMT
    ws.getCell(row, 7).value = totals.income
    ws.getCell(row, 7).numFmt = CURRENCY_FMT
    styleTotal(ws, row, headers.length)
    ws.mergeCells(row, 1, row, 4)
  }
  ws.autoFilter = 'A1:I1'
}

function addExpenseSheet(wb: Workbook, expenses: Expense[]) {
  const ws = wb.addWorksheet('Gastos', { views: [{ state: 'frozen', ySplit: 1 }] })
  const headers: Array<[string, number]> = [
    ['Fecha', 13],
    ['Categoría', 20],
    ['Detalle', 42],
    ['Monto', 16],
  ]
  headers.forEach(([text, width], index) => {
    ws.getColumn(index + 1).width = width
    ws.getCell(1, index + 1).value = text
  })
  styleHeader(ws, 1, headers.length)

  const sorted = ascByDate(expenses)
  let row = 2
  let total = 0
  sorted.forEach((expense, index) => {
    ws.getCell(row, 1).value = excelDate(expense.date)
    ws.getCell(row, 2).value = expense.category
    ws.getCell(row, 3).value = expense.description
    ws.getCell(row, 4).value = expense.amount
    ws.getCell(row, 1).numFmt = DATE_FMT
    ws.getCell(row, 4).numFmt = CURRENCY_FMT
    ws.getCell(row, 3).alignment = { vertical: 'middle', wrapText: true }
    styleZebra(ws, row, headers.length, index)
    total += expense.amount
    row += 1
  })

  if (sorted.length === 0) {
    ws.getCell(row, 1).value = 'Sin registros en este periodo.'
    ws.mergeCells(row, 1, row, headers.length)
    ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
  } else {
    ws.getCell(row, 1).value = 'TOTAL'
    ws.getCell(row, 4).value = total
    ws.getCell(row, 4).numFmt = CURRENCY_FMT
    styleTotal(ws, row, headers.length)
    ws.mergeCells(row, 1, row, 3)
  }
  ws.autoFilter = 'A1:D1'
}

function addWithdrawalSheet(wb: Workbook, withdrawals: Withdrawal[]) {
  const ws = wb.addWorksheet('Retiros', { views: [{ state: 'frozen', ySplit: 1 }] })
  const headers: Array<[string, number]> = [
    ['Fecha', 13],
    ['Persona / concepto', 26],
    ['Nota', 38],
    ['Monto', 16],
  ]
  headers.forEach(([text, width], index) => {
    ws.getColumn(index + 1).width = width
    ws.getCell(1, index + 1).value = text
  })
  styleHeader(ws, 1, headers.length)

  const sorted = ascByDate(withdrawals)
  let row = 2
  let total = 0
  sorted.forEach((withdrawal, index) => {
    ws.getCell(row, 1).value = excelDate(withdrawal.date)
    ws.getCell(row, 2).value = withdrawal.person
    ws.getCell(row, 3).value = withdrawal.note ?? ''
    ws.getCell(row, 4).value = withdrawal.amount
    ws.getCell(row, 1).numFmt = DATE_FMT
    ws.getCell(row, 4).numFmt = CURRENCY_FMT
    ws.getCell(row, 3).alignment = { vertical: 'middle', wrapText: true }
    styleZebra(ws, row, headers.length, index)
    total += withdrawal.amount
    row += 1
  })

  if (sorted.length === 0) {
    ws.getCell(row, 1).value = 'Sin registros en este periodo.'
    ws.mergeCells(row, 1, row, headers.length)
    ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
  } else {
    ws.getCell(row, 1).value = 'TOTAL'
    ws.getCell(row, 4).value = total
    ws.getCell(row, 4).numFmt = CURRENCY_FMT
    styleTotal(ws, row, headers.length)
    ws.mergeCells(row, 1, row, 3)
  }
  ws.autoFilter = 'A1:D1'
}

function addClientsSheet(wb: Workbook, works: Work[]) {
  const ws = wb.addWorksheet('Clientes', { views: [{ state: 'frozen', ySplit: 1 }] })
  const headers: Array<[string, number]> = [
    ['Cliente', 36],
    ['Trabajos', 12],
    ['Horas', 12],
    ['Total facturado', 19],
    ['Por cobrar', 18],
  ]
  headers.forEach(([text, width], index) => {
    ws.getColumn(index + 1).width = width
    ws.getCell(1, index + 1).value = text
  })
  styleHeader(ws, 1, headers.length)

  const clients = [...clientSummaries(works)].sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es'),
  )
  let row = 2
  clients.forEach((client, index) => {
    ws.getCell(row, 1).value = client.name
    ws.getCell(row, 2).value = client.works
    ws.getCell(row, 3).value = client.hours
    ws.getCell(row, 4).value = client.amount
    ws.getCell(row, 5).value = client.pendingAmount
    ws.getCell(row, 3).numFmt = HOURS_FMT
    ws.getCell(row, 4).numFmt = CURRENCY_FMT
    ws.getCell(row, 5).numFmt = CURRENCY_FMT
    styleZebra(ws, row, headers.length, index)
    row += 1
  })

  if (clients.length === 0) {
    ws.getCell(row, 1).value = 'Sin clientes en este periodo.'
    ws.mergeCells(row, 1, row, headers.length)
    ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
  } else {
    const totals = computeTotals(works, [], [])
    ws.getCell(row, 1).value = 'TOTAL'
    ws.getCell(row, 2).value = totals.workCount
    ws.getCell(row, 3).value = totals.hours
    ws.getCell(row, 3).numFmt = HOURS_FMT
    ws.getCell(row, 4).value = totals.income
    ws.getCell(row, 4).numFmt = CURRENCY_FMT
    ws.getCell(row, 5).value = totals.pendingIncome
    ws.getCell(row, 5).numFmt = CURRENCY_FMT
    styleTotal(ws, row, headers.length)
  }
  ws.autoFilter = 'A1:E1'
}

function addSummarySheet(wb: Workbook, data: AppData, scope: ExportScope, scoped: AppData) {
  const ws = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }] })
  const widths = [40, 18, 16, 16, 16, 16, 16]
  widths.forEach((width, index) => {
    ws.getColumn(index + 1).width = width
  })

  ws.mergeCells('A1:G1')
  ws.getCell('A1').value = `Contabilidad — ${data.settings.machineName}`
  ws.getCell('A1').font = { bold: true, size: 18, color: { argb: TXT_DARK } }
  ws.getRow(1).height = 28

  ws.mergeCells('A2:G2')
  ws.getCell('A2').value =
    scope.kind === 'all' ? 'Historial completo' : `Mes: ${formatMonthLabel(scope.month)}`
  ws.getCell('A2').font = { bold: true, size: 11, color: { argb: TXT_AMBER } }

  ws.mergeCells('A3:G3')
  ws.getCell('A3').value = `Generado el ${formatDateTime(Date.now())}`
  ws.getCell('A3').font = { size: 9.5, color: { argb: TXT_MUTED } }

  const totals = computeTotals(scoped.works, scoped.expenses, scoped.withdrawals)

  ws.getCell('A5').value = 'Concepto'
  ws.getCell('B5').value = 'Valor'
  styleHeader(ws, 5, 2)

  const summaryRows: Array<{
    label: string
    value: number
    numFmt?: string
    fill?: string
    bold?: boolean
  }> = [
    { label: 'Ingresos por trabajos', value: totals.income, numFmt: CURRENCY_FMT },
    { label: 'Recaudado (trabajos pagados)', value: totals.paidIncome, numFmt: CURRENCY_FMT },
    { label: 'Por cobrar (trabajos pendientes)', value: totals.pendingIncome, numFmt: CURRENCY_FMT },
    { label: 'Gastos operativos', value: totals.expenses, numFmt: CURRENCY_FMT },
    { label: 'Retiros y pagos', value: totals.withdrawals, numFmt: CURRENCY_FMT },
    {
      label: 'Capital (ingresos − gastos − retiros)',
      value: totals.balance,
      numFmt: CURRENCY_FMT,
      fill: BG_TOTAL,
      bold: true,
    },
    { label: 'Horas trabajadas', value: totals.hours, numFmt: HOURS_FMT },
    { label: 'Trabajos registrados', value: totals.workCount, numFmt: '0' },
  ]

  let row = 6
  for (const item of summaryRows) {
    const labelCell = ws.getCell(row, 1)
    const valueCell = ws.getCell(row, 2)
    labelCell.value = item.label
    valueCell.value = item.value
    if (item.numFmt) valueCell.numFmt = item.numFmt
    valueCell.alignment = { horizontal: 'right' }
    for (const cell of [labelCell, valueCell]) {
      cell.border = { bottom: { style: 'hair', color: { argb: LINE_SOFT } } }
      cell.fill = solid(item.fill ?? 'FFFFFFFF')
      if (item.bold) cell.font = { bold: true, color: { argb: TXT_DARK } }
    }
    row += 1
  }

  // Dejamos el renglón 14 en blanco como separación antes del resumen por cliente/mes.
  row = 15

  if (scope.kind === 'all') {
    ws.getCell(row, 1).value = 'Resumen por mes'
    ws.getCell(row, 1).font = { bold: true, size: 12, color: { argb: TXT_DARK } }
    ws.mergeCells(row, 1, row, 7)
    row += 1

    const headers = ['Mes', 'Trabajos', 'Horas', 'Ingresos', 'Gastos', 'Retiros', 'Balance']
    headers.forEach((text, index) => {
      ws.getCell(row, index + 1).value = text
    })
    styleHeader(ws, row, headers.length)
    row += 1

    const months = aggregateMonths(scoped)
    if (months.length === 0) {
      ws.getCell(row, 1).value = 'Sin registros todavía.'
      ws.mergeCells(row, 1, row, 7)
      ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
    } else {
      months.forEach((month, index) => {
        ws.getCell(row, 1).value = formatMonthLabel(month.month)
        ws.getCell(row, 2).value = month.workCount
        ws.getCell(row, 3).value = month.hours
        ws.getCell(row, 3).numFmt = HOURS_FMT
        ws.getCell(row, 4).value = month.income
        ws.getCell(row, 5).value = month.expenses
        ws.getCell(row, 6).value = month.withdrawals
        ws.getCell(row, 7).value = month.balance
        for (const col of [4, 5, 6, 7]) ws.getCell(row, col).numFmt = CURRENCY_FMT
        styleZebra(ws, row, 7, index)
        row += 1
      })
      ws.getCell(row, 1).value = 'TOTAL'
      ws.getCell(row, 2).value = totals.workCount
      ws.getCell(row, 3).value = totals.hours
      ws.getCell(row, 3).numFmt = HOURS_FMT
      ws.getCell(row, 4).value = totals.income
      ws.getCell(row, 5).value = totals.expenses
      ws.getCell(row, 6).value = totals.withdrawals
      ws.getCell(row, 7).value = totals.balance
      for (const col of [4, 5, 6, 7]) ws.getCell(row, col).numFmt = CURRENCY_FMT
      styleTotal(ws, row, 7)
    }
    return
  }

  // Reporte de un solo mes: clientes y categorías de gasto
  const monthClients = [...clientSummaries(scoped.works)].sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es'),
  )
  ws.getCell(row, 1).value = 'Ingresos por cliente'
  ws.getCell(row, 1).font = { bold: true, size: 12, color: { argb: TXT_DARK } }
  ws.mergeCells(row, 1, row, 4)
  row += 1
  ;['Cliente', 'Trabajos', 'Horas', 'Total facturado'].forEach((text, index) => {
    ws.getCell(row, index + 1).value = text
  })
  styleHeader(ws, row, 4)
  row += 1
  if (monthClients.length === 0) {
    ws.getCell(row, 1).value = 'Sin trabajos en este mes.'
    ws.mergeCells(row, 1, row, 4)
    ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
    row += 1
  } else {
    monthClients.forEach((client, index) => {
      ws.getCell(row, 1).value = client.name
      ws.getCell(row, 2).value = client.works
      ws.getCell(row, 3).value = client.hours
      ws.getCell(row, 3).numFmt = HOURS_FMT
      ws.getCell(row, 4).value = client.amount
      ws.getCell(row, 4).numFmt = CURRENCY_FMT
      styleZebra(ws, row, 4, index)
      row += 1
    })
  }

  row += 1
  const categories = categoryTotals(scoped.expenses)
  ws.getCell(row, 1).value = 'Gastos por categoría'
  ws.getCell(row, 1).font = { bold: true, size: 12, color: { argb: TXT_DARK } }
  ws.mergeCells(row, 1, row, 3)
  row += 1
  ;['Categoría', 'Gastos', 'Monto'].forEach((text, index) => {
    ws.getCell(row, index + 1).value = text
  })
  styleHeader(ws, row, 3)
  row += 1
  if (categories.length === 0) {
    ws.getCell(row, 1).value = 'Sin gastos en este mes.'
    ws.mergeCells(row, 1, row, 3)
    ws.getCell(row, 1).font = { italic: true, color: { argb: TXT_MUTED } }
  } else {
    categories.forEach((category, index) => {
      ws.getCell(row, 1).value = category.category
      ws.getCell(row, 2).value = category.count
      ws.getCell(row, 3).value = category.amount
      ws.getCell(row, 3).numFmt = CURRENCY_FMT
      styleZebra(ws, row, 3, index)
      row += 1
    })
  }
}

/** Genera el libro de Excel (Resumen, Ingresos, Gastos, Retiros y Clientes) y lo devuelve como Blob. */
export async function buildExcelBlob(data: AppData, scope: ExportScope): Promise<Blob> {
  const ExcelJS = await loadExcelJs()
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Mi Máquina'
  workbook.lastModifiedBy = 'Mi Máquina'
  workbook.created = new Date()
  workbook.modified = new Date()
  workbook.title =
    scope.kind === 'all'
      ? `Contabilidad — ${data.settings.machineName}`
      : `Contabilidad ${formatMonthLabel(scope.month)} — ${data.settings.machineName}`

  const scoped = scope.kind === 'month' ? dataForMonth(data, scope.month) : data

  addSummarySheet(workbook, data, scope, scoped)
  addIncomeSheet(workbook, scoped.works)
  addExpenseSheet(workbook, scoped.expenses)
  addWithdrawalSheet(workbook, scoped.withdrawals)
  addClientsSheet(workbook, scoped.works)

  const buffer = await workbook.xlsx.writeBuffer()
  return new Blob([new Uint8Array(buffer as ArrayBuffer)], { type: MIME_XLSX })
}
