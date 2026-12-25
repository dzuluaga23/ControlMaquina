import {
  APP_ID,
  DEFAULT_EXPENSE_CATEGORY,
  DEFAULT_MACHINE_NAME,
  DEFAULT_RATES,
  EXPENSE_CATEGORIES,
} from './constants'
import {
  isValidDateISO,
  round2,
} from './format'
import type {
  AppData,
  AppSettings,
  BackupFile,
  Expense,
  InvoiceIssuer,
  Withdrawal,
  Work,
  WorkStatus,
} from './types'

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function emptyIssuer(): InvoiceIssuer {
  return { name: '', idNumber: '', phone: '', paymentInfo: '' }
}

export function defaultSettings(): AppSettings {
  return {
    machineName: DEFAULT_MACHINE_NAME,
    rates: [...DEFAULT_RATES],
    clientRates: {},
    lastRate: DEFAULT_RATES[1],
    lastExpenseCategory: DEFAULT_EXPENSE_CATEGORY,
    lastBackupAt: null,
    issuer: emptyIssuer(),
    clientDocs: {},
  }
}

/** Los trabajos guardados antes de existir el estado de cobro se toman como pendientes. */
export function normalizeWorkStatus(work: Work): Work {
  if (work.status === 'paid' || work.status === 'pending') return work
  return { ...work, status: 'pending' }
}

export function normalizeClientName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

export function clientKey(name: string): string {
  return normalizeClientName(name).toLocaleLowerCase('es-CO')
}

export function computeHours(odometerStart: number, odometerEnd: number): number {
  return round2(Math.max(0, odometerEnd - odometerStart))
}

export function computeAmount(hours: number, rate: number): number {
  return Math.round(hours * rate)
}

export function rateOptions(settings: AppSettings, currentRate?: number): number[] {
  const list = [...settings.rates]
  if (currentRate && currentRate > 0 && !list.includes(currentRate)) list.push(currentRate)
  return [...new Set(list)]
}

export function expenseCategoryOptions(current?: string): string[] {
  const list = [...EXPENSE_CATEGORIES]
  if (current && !list.includes(current)) list.push(current)
  return list
}

// ---------- Orden y odómetro ----------

export function compareWorksAsc(a: Work, b: Work): number {
  return a.date.localeCompare(b.date) || a.createdAt - b.createdAt || a.id.localeCompare(b.id)
}

export function sortWorksDesc(works: Work[]): Work[] {
  return [...works].sort((a, b) => -compareWorksAsc(a, b))
}

export function sortByDateDesc<T extends { date: string; createdAt: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
}

/**
 * Último trabajo registrado antes de una fecha (y momento) dados.
 * Sirve para proponer el odómetro inicial y para avisar si el inicial es menor que el final anterior.
 */
export function previousWorkBefore(
  works: Work[],
  date: string,
  createdAt: number,
  excludeId?: string,
): Work | null {
  const candidates = works
    .filter((work) => work.id !== excludeId)
    .filter((work) => work.date < date || (work.date === date && work.createdAt <= createdAt))
    .sort(compareWorksAsc)
  return candidates.length ? candidates[candidates.length - 1] : null
}

export function latestWork(works: Work[]): Work | null {
  const sorted = sortWorksDesc(works)
  return sorted[0] ?? null
}

// ---------- Resúmenes ----------

export type ClientSummary = {
  key: string
  name: string
  works: number
  hours: number
  amount: number
  lastDate: string
  lastRate: number
  pendingCount: number
  pendingAmount: number
}

export function clientSummaries(works: Work[]): ClientSummary[] {
  const map = new Map<string, ClientSummary>()
  // De más reciente a más antiguo: el primer nombre y la primera tarifa son los últimos usados.
  for (const work of sortWorksDesc(works)) {
    const key = clientKey(work.client)
    const pending = work.status !== 'paid'
    const existing = map.get(key)
    if (!existing) {
      map.set(key, {
        key,
        name: normalizeClientName(work.client),
        works: 1,
        hours: work.hours,
        amount: work.amount,
        lastDate: work.date,
        lastRate: work.rate,
        pendingCount: pending ? 1 : 0,
        pendingAmount: pending ? work.amount : 0,
      })
    } else {
      existing.works += 1
      existing.hours = round2(existing.hours + work.hours)
      existing.amount += work.amount
      if (pending) {
        existing.pendingCount += 1
        existing.pendingAmount += work.amount
      }
    }
  }
  return [...map.values()].sort(
    (a, b) => b.lastDate.localeCompare(a.lastDate) || b.amount - a.amount || a.name.localeCompare(b.name, 'es'),
  )
}

export type Totals = {
  income: number
  paidIncome: number
  pendingIncome: number
  expenses: number
  withdrawals: number
  balance: number
  hours: number
  workCount: number
  paidCount: number
  pendingCount: number
  expenseCount: number
  withdrawalCount: number
}

export function computeTotals(
  works: Work[],
  expenses: Expense[],
  withdrawals: Withdrawal[],
): Totals {
  let income = 0
  let paidIncome = 0
  let pendingIncome = 0
  let hours = 0
  let paidCount = 0
  let pendingCount = 0
  for (const work of works) {
    income += work.amount
    hours += work.hours
    if (work.status === 'paid') {
      paidIncome += work.amount
      paidCount += 1
    } else {
      pendingIncome += work.amount
      pendingCount += 1
    }
  }
  let expenseTotal = 0
  for (const expense of expenses) expenseTotal += expense.amount
  let withdrawalTotal = 0
  for (const withdrawal of withdrawals) withdrawalTotal += withdrawal.amount
  return {
    income,
    paidIncome,
    pendingIncome,
    expenses: expenseTotal,
    withdrawals: withdrawalTotal,
    balance: income - expenseTotal - withdrawalTotal,
    hours: round2(hours),
    workCount: works.length,
    paidCount,
    pendingCount,
    expenseCount: expenses.length,
    withdrawalCount: withdrawals.length,
  }
}

export function filterByMonth<T extends { date: string }>(items: T[], month: string | 'all'): T[] {
  if (month === 'all') return items
  return items.filter((item) => item.date.startsWith(month))
}

export function dataForMonth(data: AppData, month: string): AppData {
  return {
    works: filterByMonth(data.works, month),
    expenses: filterByMonth(data.expenses, month),
    withdrawals: filterByMonth(data.withdrawals, month),
    settings: data.settings,
  }
}

export function monthsWithData(items: Array<{ date: string }>): string[] {
  return [...new Set(items.map((item) => item.date.slice(0, 7)))].sort((a, b) => b.localeCompare(a))
}

export type MonthTotals = Totals & { month: string }

export function aggregateMonths(data: Pick<AppData, 'works' | 'expenses' | 'withdrawals'>): MonthTotals[] {
  const months = [
    ...new Set([
      ...data.works.map((work) => work.date.slice(0, 7)),
      ...data.expenses.map((expense) => expense.date.slice(0, 7)),
      ...data.withdrawals.map((withdrawal) => withdrawal.date.slice(0, 7)),
    ]),
  ].sort((a, b) => b.localeCompare(a))
  return months.map((month) => ({
    month,
    ...computeTotals(
      filterByMonth(data.works, month),
      filterByMonth(data.expenses, month),
      filterByMonth(data.withdrawals, month),
    ),
  }))
}

export type CategoryTotal = {
  category: string
  amount: number
  count: number
}

export function categoryTotals(expenses: Expense[]): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>()
  for (const expense of expenses) {
    const existing = map.get(expense.category)
    if (existing) {
      existing.amount += expense.amount
      existing.count += 1
    } else {
      map.set(expense.category, { category: expense.category, amount: expense.amount, count: 1 })
    }
  }
  return [...map.values()].sort(
    (a, b) => b.amount - a.amount || a.category.localeCompare(b.category, 'es'),
  )
}

/** Mes inicial para reportes: el actual si tiene datos; si no, el más reciente con datos. */
export function pickReportMonth(data: AppData, currentMonth: string): string {
  const months = aggregateMonths(data).map((item) => item.month)
  if (months.includes(currentMonth)) return currentMonth
  return months[0] ?? currentMonth
}

// ---------- Configuración y respaldo ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function mergeSettings(raw: unknown): AppSettings {
  const base = defaultSettings()
  if (!isRecord(raw)) return base

  const machineName =
    typeof raw.machineName === 'string' && raw.machineName.trim()
      ? raw.machineName.trim().slice(0, 60)
      : base.machineName

  let rates = base.rates
  if (Array.isArray(raw.rates) && raw.rates.length === 2) {
    const [first, second] = raw.rates
    if (
      typeof first === 'number' &&
      typeof second === 'number' &&
      Number.isFinite(first) &&
      Number.isFinite(second) &&
      first > 0 &&
      second > 0
    ) {
      rates = [Math.round(first), Math.round(second)]
    }
  }

  const clientRates: Record<string, number> = {}
  if (isRecord(raw.clientRates)) {
    for (const [key, value] of Object.entries(raw.clientRates)) {
      if (key && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        clientRates[key] = Math.round(value)
      }
    }
  }

  const lastRateCandidate =
    typeof raw.lastRate === 'number' && Number.isFinite(raw.lastRate) ? Math.round(raw.lastRate) : null
  const lastRate =
    lastRateCandidate !== null && rates.includes(lastRateCandidate)
      ? lastRateCandidate
      : (rates[1] ?? rates[0] ?? DEFAULT_RATES[1])

  const lastExpenseCategory =
    typeof raw.lastExpenseCategory === 'string' && raw.lastExpenseCategory.trim()
      ? raw.lastExpenseCategory.trim().slice(0, 40)
      : base.lastExpenseCategory

  const lastBackupAt =
    typeof raw.lastBackupAt === 'number' && Number.isFinite(raw.lastBackupAt) && raw.lastBackupAt > 0
      ? raw.lastBackupAt
      : null

  const issuer = emptyIssuer()
  if (isRecord(raw.issuer)) {
    if (typeof raw.issuer.name === 'string') issuer.name = raw.issuer.name.trim().slice(0, 80)
    if (typeof raw.issuer.idNumber === 'string') issuer.idNumber = raw.issuer.idNumber.trim().slice(0, 40)
    if (typeof raw.issuer.phone === 'string') issuer.phone = raw.issuer.phone.trim().slice(0, 40)
    if (typeof raw.issuer.paymentInfo === 'string') {
      issuer.paymentInfo = raw.issuer.paymentInfo.trim().slice(0, 400)
    }
  }

  const clientDocs: Record<string, string> = {}
  if (isRecord(raw.clientDocs)) {
    for (const [key, value] of Object.entries(raw.clientDocs)) {
      if (key && typeof value === 'string' && value.trim()) {
        clientDocs[key] = value.trim().slice(0, 60)
      }
    }
  }

  return { machineName, rates, clientRates, lastRate, lastExpenseCategory, lastBackupAt, issuer, clientDocs }
}

export function makeBackup(data: AppData, now = Date.now()): BackupFile {
  return {
    app: APP_ID,
    version: 1,
    exportedAt: new Date(now).toISOString(),
    works: data.works.map((work) => ({ ...work })),
    expenses: data.expenses.map((expense) => ({ ...expense })),
    withdrawals: data.withdrawals.map((withdrawal) => ({ ...withdrawal })),
    settings: {
      ...data.settings,
      rates: [...data.settings.rates],
      clientRates: { ...data.settings.clientRates },
      issuer: { ...data.settings.issuer },
      clientDocs: { ...data.settings.clientDocs },
    },
  }
}

function invalid(message: string): never {
  throw new Error(message)
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function validTimestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function ensureId(value: unknown, used: Set<string>): string {
  let id = typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : newId()
  if (used.has(id)) id = newId()
  used.add(id)
  return id
}

function sanitizeWork(raw: unknown, used: Set<string>): Work {
  if (!isRecord(raw)) invalid('Hay un trabajo con formato inválido.')
  const date = raw.date
  if (typeof date !== 'string' || !isValidDateISO(date)) {
    invalid('Hay un trabajo con una fecha inválida.')
  }
  const client = normalizeClientName(typeof raw.client === 'string' ? raw.client : '')
  if (!client) invalid('Hay un trabajo sin cliente.')

  const odometerStart = finiteNumber(raw.odometerStart)
  const odometerEnd = finiteNumber(raw.odometerEnd)
  if (odometerStart === null || odometerEnd === null || odometerStart < 0 || odometerEnd < 0) {
    invalid('Hay un trabajo con odómetros inválidos.')
  }
  if (odometerEnd <= odometerStart) {
    invalid('Hay un trabajo con el odómetro final menor o igual al inicial.')
  }

  const rateRaw = finiteNumber(raw.rate)
  if (rateRaw === null || rateRaw <= 0) invalid('Hay un trabajo con una tarifa inválida.')
  const rate = Math.round(rateRaw)

  // Siempre recalculamos horas y total a partir de los odómetros para no confiar en valores editados.
  const hours = computeHours(odometerStart, odometerEnd)
  const amount = computeAmount(hours, rate)
  const createdAt = validTimestamp(raw.createdAt) ?? Date.now()
  const updatedAt = validTimestamp(raw.updatedAt) ?? createdAt
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 300) : ''
  // Respaldos antiguos sin estado de cobro quedan como pendientes; un valor extraño sí es daño.
  let status: WorkStatus
  if (raw.status === undefined || raw.status === null) {
    status = 'pending'
  } else if (raw.status === 'pending' || raw.status === 'paid') {
    status = raw.status
  } else {
    invalid('Hay un trabajo con un estado de cobro inválido.')
  }

  const work: Work = {
    id: ensureId(raw.id, used),
    date,
    client: client.slice(0, 80),
    odometerStart,
    odometerEnd,
    hours,
    rate,
    amount,
    status,
    createdAt,
    updatedAt,
  }
  if (note) work.note = note
  return work
}

function sanitizeExpense(raw: unknown, used: Set<string>): Expense {
  if (!isRecord(raw)) invalid('Hay un gasto con formato inválido.')
  const date = raw.date
  if (typeof date !== 'string' || !isValidDateISO(date)) {
    invalid('Hay un gasto con una fecha inválida.')
  }
  const amountRaw = finiteNumber(raw.amount)
  if (amountRaw === null || amountRaw <= 0) invalid('Hay un gasto con un monto inválido.')
  const category =
    typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 40) : 'Otros'
  const description =
    typeof raw.description === 'string' ? raw.description.trim().slice(0, 200) : ''
  const createdAt = validTimestamp(raw.createdAt) ?? Date.now()
  const updatedAt = validTimestamp(raw.updatedAt) ?? createdAt
  return {
    id: ensureId(raw.id, used),
    date,
    category,
    description,
    amount: Math.round(amountRaw),
    createdAt,
    updatedAt,
  }
}

function sanitizeWithdrawal(raw: unknown, used: Set<string>): Withdrawal {
  if (!isRecord(raw)) invalid('Hay un retiro con formato inválido.')
  const date = raw.date
  if (typeof date !== 'string' || !isValidDateISO(date)) {
    invalid('Hay un retiro con una fecha inválida.')
  }
  const person = typeof raw.person === 'string' ? raw.person.trim().slice(0, 80) : ''
  if (!person) invalid('Hay un retiro sin persona o concepto.')
  const amountRaw = finiteNumber(raw.amount)
  if (amountRaw === null || amountRaw <= 0) invalid('Hay un retiro con un monto inválido.')
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : ''
  const createdAt = validTimestamp(raw.createdAt) ?? Date.now()
  const updatedAt = validTimestamp(raw.updatedAt) ?? createdAt
  const withdrawal: Withdrawal = {
    id: ensureId(raw.id, used),
    date,
    person,
    amount: Math.round(amountRaw),
    createdAt,
    updatedAt,
  }
  if (note) withdrawal.note = note
  return withdrawal
}

/** Valida un respaldo importado y lo normaliza. Lanza Error con un mensaje claro si no sirve. */
export function validateBackup(raw: unknown): BackupFile {
  if (!isRecord(raw) || raw.app !== APP_ID) {
    invalid('El archivo no es un respaldo de Mi Máquina.')
  }
  if (raw.version !== 1) {
    invalid('La versión del respaldo no es compatible.')
  }
  if (!Array.isArray(raw.works) || !Array.isArray(raw.expenses) || !Array.isArray(raw.withdrawals)) {
    invalid('El respaldo está incompleto o dañado.')
  }
  const workIds = new Set<string>()
  const expenseIds = new Set<string>()
  const withdrawalIds = new Set<string>()
  const works = raw.works.map((item) => sanitizeWork(item, workIds))
  const expenses = raw.expenses.map((item) => sanitizeExpense(item, expenseIds))
  const withdrawals = raw.withdrawals.map((item) => sanitizeWithdrawal(item, withdrawalIds))
  return {
    app: APP_ID,
    version: 1,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    works,
    expenses,
    withdrawals,
    settings: mergeSettings(raw.settings),
  }
}
