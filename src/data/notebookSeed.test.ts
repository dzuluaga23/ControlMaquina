import { describe, expect, it } from 'vitest'
import {
  NOTEBOOK_EXPENSE_COUNT,
  NOTEBOOK_MACHINE_NAME,
  NOTEBOOK_WORK_COUNT,
  NOTEBOOK_WORKS,
  buildNotebookSeed,
} from './notebookSeed'
import { computeTotals, makeBackup, validateBackup } from '../domain/calc'
import { EXPENSE_CATEGORIES } from '../domain/constants'
import { isValidDateISO } from '../domain/format'

describe('registros del cuaderno Máquina 3', () => {
  const seed = buildNotebookSeed()

  it('carga 54 trabajos y 18 gastos sin retiros', () => {
    expect(NOTEBOOK_WORK_COUNT).toBe(54)
    expect(NOTEBOOK_EXPENSE_COUNT).toBe(18)
    expect(seed.works).toHaveLength(54)
    expect(seed.expenses).toHaveLength(18)
    expect(new Set(seed.works.map((item) => item.id)).size).toBe(54)
    expect(new Set(seed.expenses.map((item) => item.id)).size).toBe(18)
  })

  it('conserva horas y totales de la libreta (con la diferencia de 0,1 h del 07/10)', () => {
    const totals = computeTotals(seed.works, seed.expenses, [])
    expect(totals.hours).toBe(395.2)
    expect(totals.income).toBe(51376000)
    expect(totals.expenses).toBe(10838956)
    expect(totals.balance).toBe(40537044)
    expect(totals.pendingIncome).toBe(totals.income)
    expect(totals.workCount).toBe(54)
    expect(totals.expenseCount).toBe(18)
    expect(NOTEBOOK_WORKS.reduce((sum, item) => sum + item.odometerEnd - item.odometerStart, 0)).toBeCloseTo(
      395.2,
      6,
    )

    const oct7 = seed.works.find((work) => work.date === '2026-10-07')
    expect(oct7?.client).toBe('Obra Batallón')
    expect(oct7?.hours).toBe(6.6)
    expect(oct7?.note).toContain('6,7 h')
    const oct25 = seed.works.find((work) => work.date === '2026-10-25')
    expect(oct25?.client).toBe('Libardo Chicharra Vall')
    expect(oct25?.note).toContain('domingo 25/10')
  })

  it('las horas por semana coinciden con los totales del cuaderno', () => {
    const weeks = [
      ['2026-10-05', '2026-10-11', 36.5],
      ['2026-10-12', '2026-10-18', 15.2],
      ['2026-10-19', '2026-10-25', 44.3],
      ['2026-10-26', '2026-11-01', 46.5],
      ['2026-11-02', '2026-11-08', 34.8],
      ['2026-11-09', '2026-11-15', 46.5],
      ['2026-11-16', '2026-11-22', 35.6],
      ['2026-11-23', '2026-11-29', 43.9],
      ['2026-11-30', '2026-12-06', 46.2],
      ['2026-12-07', '2026-12-13', 45.7],
    ] as const
    for (const [from, to, expected] of weeks) {
      const hours = seed.works
        .filter((work) => work.date >= from && work.date <= to)
        .reduce((sum, work) => sum + work.hours, 0)
      expect(hours, `${from} a ${to}`).toBeCloseTo(expected, 6)
    }
  })

  it('aplica tarifa de $130.000/h, deja todo pendiente y normaliza la configuración', () => {
    for (const work of seed.works) {
      expect(isValidDateISO(work.date)).toBe(true)
      expect(work.rate).toBe(130000)
      expect(work.status).toBe('pending')
      expect(work.amount).toBe(Math.round(work.hours * 130000))
      expect(work.odometerEnd).toBeGreaterThan(work.odometerStart)
      expect(work.hours).toBeLessThanOrEqual(24)
    }
    const dates = seed.works.map((work) => work.date)
    expect([...dates].sort()).toEqual(dates)
    for (let index = 1; index < dates.length; index += 1) {
      expect(dates[index]).not.toBe(dates[index - 1])
    }
    expect(seed.settings.machineName).toBe(NOTEBOOK_MACHINE_NAME)
    expect(seed.settings.lastRate).toBe(130000)
    expect(Object.values(seed.settings.clientRates).every((rate) => rate === 130000)).toBe(true)
    expect(Object.keys(seed.settings.clientRates).length).toBe(
      new Set(seed.works.map((work) => work.client.toLocaleLowerCase('es-CO'))).size,
    )
  })

  it('los gastos tienen categorías válidas y las fechas del operador cuadran con sus semanas', () => {
    for (const expense of seed.expenses) {
      expect(isValidDateISO(expense.date)).toBe(true)
      expect(EXPENSE_CATEGORIES).toContain(expense.category)
      expect(expense.amount).toBeGreaterThan(0)
    }
    const operatorRows = seed.expenses.filter((expense) => expense.category === 'Operador')
    expect(operatorRows.map((expense) => expense.amount)).toEqual([
      1175500, 787000, 1013500, 949000, 628000, 1064500,
    ])
    expect(operatorRows.map((expense) => expense.date)).toEqual([
      '2026-09-19',
      '2026-09-26',
      '2026-10-03',
      '2026-10-10',
      '2026-10-17',
      '2026-10-24',
    ])
    expect(seed.expenses.reduce((sum, expense) => sum + expense.amount, 0)).toBe(10838956)
  })

  it('es determinista y se puede exportar y restaurar como respaldo válido', () => {
    const again = buildNotebookSeed()
    expect(again).toEqual(seed)
    const restored = validateBackup(
      JSON.parse(JSON.stringify(makeBackup({ ...seed, withdrawals: [] }, 1790000000000))),
    )
    expect(restored.works).toHaveLength(54)
    expect(restored.expenses).toHaveLength(18)
    expect(computeTotals(restored.works, restored.expenses, restored.withdrawals).balance).toBe(40537044)
    expect(restored.settings.machineName).toBe('Máquina 3')
  })
})
