import { clientKey, computeAmount, computeHours, defaultSettings } from '../domain/calc'
import { DEFAULT_RATES } from '../domain/constants'
import type { AppSettings, Expense, Work } from '../domain/types'

export const NOTEBOOK_MACHINE_NAME = 'Máquina 3'
export const NOTEBOOK_DEFAULT_RATE = 130000
/** Marca local para no volver a sembrar los datos del cuaderno tras borrarlos o restaurar un respaldo. */
export const NOTEBOOK_SEED_MARKER = 'mi-maquina:cuaderno-maquina-3-v1'

export type NotebookWorkSeed = {
  date: string
  client: string
  odometerStart: number
  odometerEnd: number
  note?: string
}

export type NotebookExpenseSeed = {
  date: string
  category: string
  description: string
  amount: number
}

// Trabajos transcritos de las 4 páginas de ingresos del cuaderno «Máquina 3»
// (semanas del 05/10/2026 al 12/12/2026). Se conservan los odómetros tal como
// están escritos; las horas y el total los calcula la app igual que al registrar.
export const NOTEBOOK_WORKS: NotebookWorkSeed[] = [
  // Semana 05/10/2026 - 10/10/2026
  { date: '2026-10-05', client: 'Jhon Usme Cañaveral', odometerStart: 130.0, odometerEnd: 139.5 },
  { date: '2026-10-06', client: 'Tino Vallejuelo', odometerStart: 139.5, odometerEnd: 144.3 },
  {
    date: '2026-10-07',
    client: 'Obra Batallón',
    odometerStart: 144.5,
    odometerEnd: 151.1,
    note: 'El cuaderno anota 6,7 h; 144,5 → 151,1 da 6,6 h.',
  },
  { date: '2026-10-08', client: 'Obra Batallón', odometerStart: 151.1, odometerEnd: 158.7 },
  { date: '2026-10-09', client: 'Obra Batallón', odometerStart: 158.7, odometerEnd: 166.7 },
  // Semana 12/10/2026 - 17/10/2026 (12, 13 y 14 no se trabajó)
  { date: '2026-10-15', client: 'Navices Alcaldía', odometerStart: 169.0, odometerEnd: 171.1 },
  { date: '2026-10-16', client: 'Navices Alcaldía', odometerStart: 171.1, odometerEnd: 180.2 },
  { date: '2026-10-17', client: 'Villa Oriente', odometerStart: 180.4, odometerEnd: 184.4 },
  // Semana 19/10/2026 - 24/10/2026; la fila D corresponde al domingo 25/10
  { date: '2026-10-19', client: 'Banqueo Villavicencio', odometerStart: 184.4, odometerEnd: 196.5 },
  { date: '2026-10-20', client: 'Ingeniero Mauricio', odometerStart: 196.5, odometerEnd: 200.8 },
  { date: '2026-10-21', client: 'Tino Vallejuelo', odometerStart: 201.5, odometerEnd: 203.0 },
  { date: '2026-10-22', client: 'Tino Vallejuelo', odometerStart: 203.0, odometerEnd: 210.3 },
  { date: '2026-10-23', client: 'Tino Vallejuelo', odometerStart: 210.3, odometerEnd: 220.2 },
  { date: '2026-10-24', client: 'Libardo Chicharra Vall', odometerStart: 220.2, odometerEnd: 225.7 },
  {
    date: '2026-10-25',
    client: 'Libardo Chicharra Vall',
    odometerStart: 225.7,
    odometerEnd: 229.4,
    note: 'Fila D (domingo 25/10) de la semana que el cuaderno titula 19–24/10.',
  },
  // Semana 26/10/2026 - 31/10/2026
  { date: '2026-10-26', client: 'Calles con Danilo', odometerStart: 229.5, odometerEnd: 236.4 },
  { date: '2026-10-27', client: 'Calles con Danilo', odometerStart: 236.4, odometerEnd: 247.6 },
  { date: '2026-10-28', client: 'Calles con Danilo', odometerStart: 247.6, odometerEnd: 255.9 },
  { date: '2026-10-29', client: 'Calles con Danilo', odometerStart: 255.9, odometerEnd: 265.1 },
  { date: '2026-10-30', client: 'Calles con Danilo', odometerStart: 265.1, odometerEnd: 272.5 },
  { date: '2026-10-31', client: 'Calles con Danilo', odometerStart: 272.5, odometerEnd: 276.0 },
  // Semana 02/11/2026 - 07/11/2026 (02 no se trabajó)
  { date: '2026-11-03', client: 'Calles con Danilo', odometerStart: 276.0, odometerEnd: 284.8 },
  { date: '2026-11-04', client: 'Pista de Patinaje', odometerStart: 284.8, odometerEnd: 291.8 },
  { date: '2026-11-05', client: 'Pista de Patinaje', odometerStart: 291.8, odometerEnd: 299.4 },
  { date: '2026-11-06', client: 'Pista de Patinaje', odometerStart: 299.4, odometerEnd: 309.4 },
  { date: '2026-11-07', client: 'Sacada bus', odometerStart: 309.4, odometerEnd: 310.8 },
  // Semana 09/11/2026 - 14/11/2026
  { date: '2026-11-09', client: 'Obra Batallón', odometerStart: 311.7, odometerEnd: 319.1 },
  { date: '2026-11-10', client: 'Obra Batallón', odometerStart: 319.1, odometerEnd: 328.1 },
  { date: '2026-11-11', client: 'Pista de Patinaje', odometerStart: 328.5, odometerEnd: 337.5 },
  { date: '2026-11-12', client: 'Ingeniero Mauricio', odometerStart: 337.8, odometerEnd: 348.5 },
  { date: '2026-11-13', client: 'Pista de Patinaje', odometerStart: 348.5, odometerEnd: 350.4 },
  { date: '2026-11-14', client: 'Ferney Cuervo', odometerStart: 351.8, odometerEnd: 360.3 },
  // Semana 16/11/2026 - 21/11/2026 (16 no se trabajó)
  { date: '2026-11-17', client: 'Ingeniero Felipe Plan 35', odometerStart: 361.0, odometerEnd: 367.3 },
  { date: '2026-11-18', client: 'Pista de Patinaje', odometerStart: 367.3, odometerEnd: 375.7 },
  { date: '2026-11-19', client: 'Pista de Patinaje', odometerStart: 375.7, odometerEnd: 383.9 },
  { date: '2026-11-20', client: 'Pista de Patinaje', odometerStart: 383.9, odometerEnd: 392.0 },
  { date: '2026-11-21', client: 'Pista de Patinaje', odometerStart: 392.0, odometerEnd: 396.6 },
  // Semana 23/11/2026 - 27/11/2026
  { date: '2026-11-23', client: 'Pista de Patinaje y Plan 35', odometerStart: 397.4, odometerEnd: 406.5 },
  { date: '2026-11-24', client: 'Pista de Patinaje', odometerStart: 406.5, odometerEnd: 414.7 },
  { date: '2026-11-25', client: 'Pista de Patinaje', odometerStart: 414.7, odometerEnd: 421.6 },
  { date: '2026-11-26', client: 'Pista de Patinaje', odometerStart: 421.6, odometerEnd: 431.4 },
  { date: '2026-11-27', client: 'Pista de Patinaje', odometerStart: 431.4, odometerEnd: 441.3 },
  // Semana 30/11/2026 - 05/12/2026
  { date: '2026-11-30', client: 'Pista de Patinaje', odometerStart: 445.9, odometerEnd: 453.4 },
  { date: '2026-12-01', client: 'Pista de Patinaje', odometerStart: 453.4, odometerEnd: 461.6 },
  { date: '2026-12-02', client: 'Calles con Danilo', odometerStart: 461.6, odometerEnd: 469.3 },
  { date: '2026-12-03', client: 'Calles con Danilo', odometerStart: 469.3, odometerEnd: 475.9 },
  {
    date: '2026-12-04',
    client: 'Batallón y Calles con Danilo',
    odometerStart: 475.9,
    odometerEnd: 486.4,
  },
  { date: '2026-12-05', client: 'Calles con Danilo', odometerStart: 486.4, odometerEnd: 492.1 },
  // Semana 07/12/2026 - 12/12/2026
  { date: '2026-12-07', client: 'Calles con Danilo', odometerStart: 492.1, odometerEnd: 500.4 },
  { date: '2026-12-08', client: 'Calles con Danilo', odometerStart: 500.4, odometerEnd: 507.9 },
  { date: '2026-12-09', client: 'Calles con Danilo', odometerStart: 507.9, odometerEnd: 516.0 },
  { date: '2026-12-10', client: 'Calles con Danilo', odometerStart: 516.0, odometerEnd: 524.6 },
  { date: '2026-12-11', client: 'Calles con Danilo', odometerStart: 524.6, odometerEnd: 533.5 },
  { date: '2026-12-12', client: 'Calles con Danilo', odometerStart: 533.5, odometerEnd: 537.8 },
]

// Gastos transcritos de la página de gastos. La libreta no tiene fechas: las de
// las semanas de operador salen de su calendario (semanas terminadas en sábado)
// y las demás son fechas estimadas dentro del periodo, editables en la app.
export const NOTEBOOK_EXPENSES: NotebookExpenseSeed[] = [
  { date: '2026-10-05', category: 'Almacén', description: 'Almacén', amount: 124000 },
  { date: '2026-10-05', category: 'Otros', description: 'Polavizado', amount: 300000 },
  { date: '2026-10-05', category: 'Otros', description: 'Calcos', amount: 200000 },
  { date: '2026-10-05', category: 'Mantenimiento', description: 'Balde de grasa', amount: 400000 },
  { date: '2026-10-17', category: 'Combustible', description: 'Tanqueada 1', amount: 1161943 },
  { date: '2026-11-07', category: 'Combustible', description: 'Tanqueada 2', amount: 402000 },
  {
    date: '2026-11-30',
    category: 'Combustible',
    description: 'Tanqueada 3 · $1.108.513 + $330.000',
    amount: 1438513,
  },
  {
    date: '2026-09-19',
    category: 'Operador',
    description: 'Operador Semana 1 · 51,7 h × $15.000 + $400.000',
    amount: 1175500,
  },
  {
    date: '2026-09-26',
    category: 'Operador',
    description: 'Operador Semana 2 · 25,8 h × $15.000 + $400.000',
    amount: 787000,
  },
  {
    date: '2026-10-03',
    category: 'Operador',
    description: 'Operador Semana 3 · 40,9 h × $15.000 + $400.000',
    amount: 1013500,
  },
  {
    date: '2026-10-10',
    category: 'Operador',
    description: 'Operador Semana 4 · 36,6 h × $15.000 + $400.000',
    amount: 949000,
  },
  {
    date: '2026-10-17',
    category: 'Operador',
    description: 'Operador Semana 5 · 15,2 h × $15.000 + $400.000',
    amount: 628000,
  },
  {
    date: '2026-10-24',
    category: 'Operador',
    description: 'Operador Semana 6 · 44,3 h × $15.000 + $400.000',
    amount: 1064500,
  },
  { date: '2026-10-31', category: 'Lavada', description: 'Lavada · $100.000 + $100.000', amount: 200000 },
  { date: '2026-11-14', category: 'Almacén', description: 'Almacén', amount: 65000 },
  { date: '2026-11-21', category: 'Combustible', description: 'Juan Diego ACPM', amount: 50000 },
  { date: '2026-11-28', category: 'Otros', description: 'Empeluchado', amount: 480000 },
  { date: '2026-12-12', category: 'Mantenimiento', description: 'Cambio de Aceite', amount: 400000 },
]

export const NOTEBOOK_WORK_COUNT = NOTEBOOK_WORKS.length
export const NOTEBOOK_EXPENSE_COUNT = NOTEBOOK_EXPENSES.length

export type NotebookSeed = {
  works: Work[]
  expenses: Expense[]
  settings: AppSettings
}

/** Marca de tiempo determinista (mediodía de Bogotá) para que la carga sea reproducible. */
function seedTimestamp(date: string, index: number): number {
  return Date.parse(`${date}T12:00:00-05:00`) + index * 1000
}

/**
 * Construye los registros del cuaderno «Máquina 3» con los mismos cálculos de la app.
 * Supuestos: tarifa de $130.000/h (la libreta solo anota horas), todos los trabajos
 * pendientes de cobro y sin retiros.
 */
export function buildNotebookSeed(): NotebookSeed {
  const works: Work[] = NOTEBOOK_WORKS.map((item, index) => {
    const hours = computeHours(item.odometerStart, item.odometerEnd)
    const amount = computeAmount(hours, NOTEBOOK_DEFAULT_RATE)
    const timestamp = seedTimestamp(item.date, index)
    const work: Work = {
      id: `cuaderno-m3-w-${item.date}`,
      date: item.date,
      client: item.client,
      odometerStart: item.odometerStart,
      odometerEnd: item.odometerEnd,
      hours,
      rate: NOTEBOOK_DEFAULT_RATE,
      amount,
      status: 'pending',
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    if (item.note) work.note = item.note
    return work
  })

  const expenses: Expense[] = NOTEBOOK_EXPENSES.map((item, index) => {
    const timestamp = seedTimestamp(item.date, index)
    return {
      id: `cuaderno-m3-g-${String(index + 1).padStart(2, '0')}`,
      date: item.date,
      category: item.category,
      description: item.description,
      amount: item.amount,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
  })

  const settings = defaultSettings()
  settings.machineName = NOTEBOOK_MACHINE_NAME
  settings.rates = [...DEFAULT_RATES]
  settings.lastRate = NOTEBOOK_DEFAULT_RATE
  settings.lastExpenseCategory = 'Combustible'
  settings.clientRates = Object.fromEntries(
    works.map((work) => [clientKey(work.client), NOTEBOOK_DEFAULT_RATE]),
  )

  return { works, expenses, settings }
}
