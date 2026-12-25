import { describe, expect, it } from 'vitest'
import {
  aggregateMonths,
  categoryTotals,
  clientKey,
  clientSummaries,
  computeAmount,
  computeHours,
  computeTotals,
  dataForMonth,
  defaultSettings,
  latestWork,
  makeBackup,
  normalizeWorkStatus,
  previousWorkBefore,
  validateBackup,
} from './calc'
import {
  addMonths,
  formatCOP,
  formatDateShort,
  formatHours,
  formatMonthLabel,
  formatOdometer,
  parseDecimalInput,
  slugify,
} from './format'
import type { AppData, Expense, Withdrawal, Work } from './types'

const work = (over: Partial<Work>): Work => ({
  id: 'w-base',
  date: '2026-12-01',
  client: 'Obra Batallón',
  odometerStart: 110.1,
  odometerEnd: 117.7,
  hours: 7.6,
  rate: 130000,
  amount: 988000,
  status: 'pending',
  createdAt: 1000,
  updatedAt: 1000,
  ...over,
})

const expense = (over: Partial<Expense>): Expense => ({
  id: 'e-base',
  date: '2026-12-02',
  category: 'Combustible',
  description: 'Tanqueada 1',
  amount: 400000,
  createdAt: 2000,
  updatedAt: 2000,
  ...over,
})

const withdrawal = (over: Partial<Withdrawal>): Withdrawal => ({
  id: 'r-base',
  date: '2026-12-03',
  person: 'Papá',
  note: 'Primer pago',
  amount: 1800000,
  createdAt: 3000,
  updatedAt: 3000,
  ...over,
})

function sampleData(): AppData {
  return {
    works: [
      work({ id: 'w1', date: '2026-11-28', client: 'Tino Vallejuelo', odometerStart: 100.5, odometerEnd: 108.5, hours: 8, rate: 125000, amount: 1000000, createdAt: 1 }),
      work({ id: 'w2', date: '2026-12-01', createdAt: 1000 }),
      work({ id: 'w3', date: '2026-12-05', client: 'OBRA BATALLÓN', odometerStart: 117.7, odometerEnd: 129.9, hours: 12.2, rate: 130000, amount: 1586000, status: 'paid', createdAt: 2000 }),
      work({ id: 'w4', date: '2026-12-05', client: 'Danilo Cales', odometerStart: 229.5, odometerEnd: 243.5, hours: 14, rate: 125000, amount: 1750000, createdAt: 2500 }),
    ],
    expenses: [
      expense({ id: 'e1' }),
      expense({ id: 'e2', date: '2026-12-05', category: 'Operador', description: 'Semana 1', amount: 600000 }),
      expense({ id: 'e3', date: '2026-11-29', category: 'Combustible', description: 'Tanqueada', amount: 300000 }),
    ],
    withdrawals: [
      withdrawal({ id: 'r1' }),
      withdrawal({ id: 'r2', date: '2026-11-30', person: 'Juan', amount: 100000 }),
    ],
    settings: defaultSettings(),
  }
}

describe('formato', () => {
  it('formatea pesos colombianos sin decimales', () => {
    expect(formatCOP(1586000)).toBe('$ 1.586.000')
    expect(formatCOP(-1000)).toBe('-$ 1.000')
    expect(formatCOP(0)).toBe('$ 0')
  })

  it('formatea horas con al menos un decimal y máximo dos', () => {
    expect(formatHours(7.6)).toBe('7,6 h')
    expect(formatHours(8)).toBe('8,0 h')
    expect(formatHours(7.25)).toBe('7,25 h')
  })

  it('formatea odómetros', () => {
    expect(formatOdometer(110.1)).toBe('110,1 h')
    expect(formatOdometer(8)).toBe('8 h')
  })

  it('lee decimales con coma o punto y rechaza basura', () => {
    expect(parseDecimalInput('110,1')).toBe(110.1)
    expect(parseDecimalInput('110.1')).toBe(110.1)
    expect(parseDecimalInput(' 7 ')).toBe(7)
    expect(parseDecimalInput('')).toBeNull()
    expect(parseDecimalInput('abc')).toBeNull()
    expect(parseDecimalInput('1,2,3')).toBeNull()
    expect(parseDecimalInput('-5')).toBeNull()
  })

  it('maneja meses y fechas', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(formatMonthLabel('2026-12')).toBe('Diciembre 2026')
    expect(formatDateShort('2026-12-25')).toBe('25 dic 2026')
    expect(slugify('Mi Máquina 2026')).toBe('mi-maquina-2026')
  })
})

describe('cálculos del trabajo', () => {
  it('calcula horas y total como en el cuaderno', () => {
    // 12,2 h × 130.000 = 1.586.000
    expect(computeHours(110.1, 122.3)).toBe(12.2)
    expect(computeAmount(12.2, 130000)).toBe(1586000)
    // 7,6 h × 130.000 = 988.000
    expect(computeAmount(7.6, 130000)).toBe(988000)
    // 7,0 h × 125.000 = 875.000
    expect(computeAmount(7, 125000)).toBe(875000)
    // 55,3 h × 130.000 = 7.189.000
    expect(computeAmount(55.3, 130000)).toBe(7189000)
  })

  it('conserva centésimas de hora en el cálculo', () => {
    expect(computeHours(110.1, 117.35)).toBe(7.25)
    expect(computeAmount(7.25, 130000)).toBe(942500)
  })

  it('normaliza el nombre del cliente para agrupar', () => {
    expect(clientKey('  Obra   Batallón ')).toBe('obra batallón')
    expect(clientKey('obra batallón')).toBe('obra batallón')
  })

  it('encuentra el trabajo anterior para proponer el odómetro inicial', () => {
    const works = [
      work({ id: 'a', date: '2026-12-01', createdAt: 10, odometerEnd: 117.7 }),
      work({ id: 'b', date: '2026-12-05', createdAt: 20, odometerEnd: 129.9 }),
      work({ id: 'c', date: '2026-12-03', createdAt: 30, odometerEnd: 120 }),
    ]
    expect(previousWorkBefore(works, '2026-12-02', 99)?.id).toBe('a')
    expect(previousWorkBefore(works, '2026-12-05', 15)?.id).toBe('c')
    expect(previousWorkBefore(works, '2026-12-05', 25)?.id).toBe('b')
    expect(previousWorkBefore(works, '2026-12-05', 25, 'b')?.id).toBe('c')
    expect(previousWorkBefore(works, '2026-11-30', 99)).toBeNull()
    expect(latestWork(works)?.id).toBe('b')
  })
})

describe('resúmenes', () => {
  it('agrupa clientes y suma horas y dinero', () => {
    const summaries = clientSummaries(sampleData().works)
    const batallon = summaries.find((item) => item.key === 'obra batallón')
    expect(batallon).toBeDefined()
    expect(batallon?.works).toBe(2)
    expect(batallon?.hours).toBe(19.8)
    expect(batallon?.amount).toBe(988000 + 1586000)
    expect(batallon?.lastDate).toBe('2026-12-05')
    expect(batallon?.name).toBe('OBRA BATALLÓN')
    expect(batallon?.pendingCount).toBe(1)
    expect(batallon?.pendingAmount).toBe(988000)
    // Ordenados por actividad más reciente
    expect(summaries[0].lastDate).toBe('2026-12-05')
  })

  it('calcula totales y capital: ingresos - gastos - retiros', () => {
    const data = sampleData()
    const totals = computeTotals(data.works, data.expenses, data.withdrawals)
    expect(totals.income).toBe(1000000 + 988000 + 1586000 + 1750000)
    expect(totals.expenses).toBe(1300000)
    expect(totals.withdrawals).toBe(1900000)
    expect(totals.balance).toBe(totals.income - totals.expenses - totals.withdrawals)
    expect(totals.hours).toBe(41.8)
    expect(totals.workCount).toBe(4)
    expect(totals.paidIncome).toBe(1586000)
    expect(totals.pendingIncome).toBe(1000000 + 988000 + 1750000)
    expect(totals.paidIncome + totals.pendingIncome).toBe(totals.income)
    expect(totals.paidCount).toBe(1)
    expect(totals.pendingCount).toBe(3)
  })

  it('normaliza trabajos antiguos sin estado a pendientes', () => {
    const legacy = { ...work({ id: 'legacy' }) } as Partial<Work>
    delete legacy.status
    expect(normalizeWorkStatus(legacy as Work).status).toBe('pending')
    expect(normalizeWorkStatus(work({ id: 'paid', status: 'paid' })).status).toBe('paid')
    expect(normalizeWorkStatus(work({ id: 'pending', status: 'pending' })).status).toBe('pending')
    const broken = { ...work({ id: 'broken' }), status: 'otro' } as unknown as Work
    expect(normalizeWorkStatus(broken).status).toBe('pending')
  })

  it('filtra por mes y arma el resumen mensual', () => {
    const data = sampleData()
    const december = dataForMonth(data, '2026-12')
    expect(december.works).toHaveLength(3)
    expect(december.expenses).toHaveLength(2)
    expect(december.withdrawals).toHaveLength(1)

    const months = aggregateMonths(data)
    expect(months.map((item) => item.month)).toEqual(['2026-12', '2026-11'])
    expect(months[0].income).toBe(988000 + 1586000 + 1750000)
    expect(months[0].expenses).toBe(1000000)
    expect(months[0].withdrawals).toBe(1800000)
    expect(months[0].balance).toBe(988000 + 1586000 + 1750000 - 1000000 - 1800000)
  })

  it('suma gastos por categoría de mayor a menor', () => {
    const totals = categoryTotals(sampleData().expenses)
    expect(totals[0]).toEqual({ category: 'Combustible', amount: 700000, count: 2 })
    expect(totals[1]).toEqual({ category: 'Operador', amount: 600000, count: 1 })
  })
})

describe('respaldo', () => {
  it('exporta y restaura sin perder datos', () => {
    const data = sampleData()
    const backup = makeBackup(data, 1766000000000)
    const restored = validateBackup(JSON.parse(JSON.stringify(backup)))
    expect(restored.app).toBe('mi-maquina')
    expect(restored.works).toEqual(data.works)
    expect(restored.expenses).toEqual(data.expenses)
    expect(restored.withdrawals).toEqual(data.withdrawals)
    expect(restored.settings).toEqual(data.settings)
  })

  it('recalcula horas y total desde los odómetros al restaurar', () => {
    const backup = makeBackup(sampleData())
    const tampered = JSON.parse(JSON.stringify(backup))
    tampered.works[0].hours = 999
    tampered.works[0].amount = 1
    const restored = validateBackup(tampered)
    expect(restored.works[0].hours).toBe(8)
    expect(restored.works[0].amount).toBe(1000000)
  })

  it('rechaza archivos que no son respaldos válidos', () => {
    expect(() => validateBackup(null)).toThrow()
    expect(() => validateBackup({})).toThrow()
    expect(() => validateBackup({ app: 'otra', version: 1, works: [], expenses: [], withdrawals: [] })).toThrow()
    const backup = makeBackup(sampleData())
    const badDate = JSON.parse(JSON.stringify(backup))
    badDate.works[0].date = '2026-02-31'
    expect(() => validateBackup(badDate)).toThrow(/fecha inválida/)
    const badOdo = JSON.parse(JSON.stringify(backup))
    badOdo.works[0].odometerEnd = badOdo.works[0].odometerStart
    expect(() => validateBackup(badOdo)).toThrow(/odómetro final/)
    const badExpense = JSON.parse(JSON.stringify(backup))
    badExpense.expenses[0].amount = 0
    expect(() => validateBackup(badExpense)).toThrow(/monto inválido/)
  })

  it('conserva estado de cobro, emisor y documentos al exportar y restaurar', () => {
    const data = sampleData()
    data.settings.issuer = {
      name: 'Juan Pérez',
      idNumber: '1.023.456.789',
      phone: '300 123 4567',
      paymentInfo: 'Nequi 300 123 4567',
    }
    data.settings.clientDocs = { 'obra batallón': '900.123.456-7' }
    const backup = makeBackup(data, 1766000000000)
    // El respaldo es una copia independiente.
    backup.settings.issuer.name = 'Otro'
    backup.settings.clientDocs['obra batallón'] = '000'
    expect(data.settings.issuer.name).toBe('Juan Pérez')
    expect(data.settings.clientDocs['obra batallón']).toBe('900.123.456-7')

    const fresh = validateBackup(JSON.parse(JSON.stringify(makeBackup(data))))
    expect(fresh.works.map((item) => item.status)).toEqual(['pending', 'pending', 'paid', 'pending'])
    expect(fresh.settings.issuer).toEqual({
      name: 'Juan Pérez',
      idNumber: '1.023.456.789',
      phone: '300 123 4567',
      paymentInfo: 'Nequi 300 123 4567',
    })
    expect(fresh.settings.clientDocs).toEqual({ 'obra batallón': '900.123.456-7' })
  })

  it('acepta respaldos antiguos sin estado de cobro ni datos de emisor', () => {
    const data = sampleData()
    const backup = JSON.parse(JSON.stringify(makeBackup(data)))
    for (const item of backup.works) delete item.status
    delete backup.settings.issuer
    delete backup.settings.clientDocs

    const restored = validateBackup(backup)
    expect(restored.works.every((item) => item.status === 'pending')).toBe(true)
    expect(restored.settings.issuer).toEqual({ name: '', idNumber: '', phone: '', paymentInfo: '' })
    expect(restored.settings.clientDocs).toEqual({})
    expect(computeTotals(restored.works, [], []).pendingIncome).toBe(
      restored.works.reduce((sum, item) => sum + item.amount, 0),
    )
  })

  it('rechaza un estado de cobro dañado en el respaldo', () => {
    const backup = JSON.parse(JSON.stringify(makeBackup(sampleData())))
    backup.works[0].status = 'debe'
    expect(() => validateBackup(backup)).toThrow(/estado de cobro inválido/)
  })

  it('completa configuración faltante o dañada con valores por defecto', () => {
    const backup = makeBackup(sampleData())
    const partial = JSON.parse(JSON.stringify(backup))
    partial.settings = { machineName: '  ', rates: ['x', 2], clientRates: { 'juan': -5 }, lastRate: 'mal' }
    const restored = validateBackup(partial)
    expect(restored.settings.machineName).toBe('Mi máquina')
    expect(restored.settings.rates).toEqual([125000, 130000])
    expect(restored.settings.clientRates).toEqual({})
    expect(restored.settings.lastRate).toBe(130000)
    expect(restored.settings.lastBackupAt).toBeNull()
    expect(restored.settings.issuer).toEqual({ name: '', idNumber: '', phone: '', paymentInfo: '' })
    expect(restored.settings.clientDocs).toEqual({})
  })
})
