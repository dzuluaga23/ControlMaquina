import { useMemo, useState } from 'react'
import { Info, Plus, Receipt, Wallet } from 'lucide-react'
import { useApp } from '../data/store'
import { filterByMonth, monthsWithData, sortByDateDesc } from '../domain/calc'
import { formatCOP, formatDateShort } from '../domain/format'
import type { Expense, Withdrawal } from '../domain/types'
import { Button, Empty, MonthSelect, Segmented } from '../components/ui'

type Mode = 'expenses' | 'withdrawals'

export function ExpensesScreen({
  onNewExpense,
  onEditExpense,
  onNewWithdrawal,
  onEditWithdrawal,
}: {
  onNewExpense: () => void
  onEditExpense: (expense: Expense) => void
  onNewWithdrawal: () => void
  onEditWithdrawal: (withdrawal: Withdrawal) => void
}) {
  const { data } = useApp()
  const { expenses, withdrawals } = data
  const [mode, setMode] = useState<Mode>('expenses')
  const [month, setMonth] = useState('all')

  const months = useMemo(
    () => monthsWithData([...expenses, ...withdrawals]),
    [expenses, withdrawals],
  )
  const filteredExpenses = useMemo(
    () => sortByDateDesc(filterByMonth(expenses, month)),
    [expenses, month],
  )
  const filteredWithdrawals = useMemo(
    () => sortByDateDesc(filterByMonth(withdrawals, month)),
    [withdrawals, month],
  )

  const isExpenses = mode === 'expenses'
  const count = isExpenses ? filteredExpenses.length : filteredWithdrawals.length
  const total = isExpenses
    ? filteredExpenses.reduce((sum, expense) => sum + expense.amount, 0)
    : filteredWithdrawals.reduce((sum, withdrawal) => sum + withdrawal.amount, 0)
  const hasAnyInMode = isExpenses ? expenses.length > 0 : withdrawals.length > 0

  const emptyTitle = hasAnyInMode
    ? 'Sin registros en este filtro'
    : isExpenses
      ? 'Aún no hay gastos'
      : 'Aún no hay retiros'
  const emptyDescription = hasAnyInMode
    ? 'Prueba con otro mes o selecciona «Todos los meses».'
    : isExpenses
      ? 'Registra las salidas de la máquina: combustible, operador, mantenimiento, repuestos, lavada…'
      : 'Aquí van los pagos o adelantos a socios o trabajadores (por ejemplo, Papá o Juan). No son gastos de la máquina.'

  return (
    <div className="space-y-4 pt-1">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="label">Salidas</p>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight">Gastos</h1>
        </div>
        <Button
          variant="primary"
          onClick={isExpenses ? onNewExpense : onNewWithdrawal}
          className="shrink-0 px-3 py-2.5 text-[13.5px]"
        >
          <Plus size={16} />
          {isExpenses ? 'Nuevo gasto' : 'Nuevo retiro'}
        </Button>
      </header>

      <Segmented<Mode>
        options={[
          { value: 'expenses', label: 'Gastos' },
          { value: 'withdrawals', label: 'Retiros / pagos' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <MonthSelect value={month} onChange={setMonth} months={months} />

      {!isExpenses ? (
        <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-2.5 text-[12px] leading-snug text-muted">
          <Info size={14} className="mt-0.5 shrink-0 text-brand" />
          Los retiros o pagos no son gastos de la máquina: se restan del capital por separado.
        </p>
      ) : null}

      {count > 0 ? (
        <>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-2.5">
            <span className="text-[12px] text-muted">
              {count} {isExpenses ? `gasto${count === 1 ? '' : 's'}` : `retiro${count === 1 ? '' : 's'}`}
            </span>
            <span
              className={`num text-[14px] font-semibold ${isExpenses ? 'text-danger' : 'text-brand-soft'}`}
            >
              {formatCOP(total)}
            </span>
          </div>

          <div className="card overflow-hidden">
            <ul className="divide-y divide-line/70">
              {isExpenses
                ? filteredExpenses.map((expense) => (
                    <li key={expense.id}>
                      <button
                        type="button"
                        onClick={() => onEditExpense(expense)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] active:bg-white/[0.05]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="chip">{expense.category}</span>
                            <span className="text-[11px] text-muted">
                              {formatDateShort(expense.date)}
                            </span>
                          </div>
                          {expense.description ? (
                            <p className="mt-1.5 truncate text-[14px] font-medium text-text">
                              {expense.description}
                            </p>
                          ) : null}
                        </div>
                        <p className="num shrink-0 text-[15px] font-semibold text-danger">
                          −{formatCOP(expense.amount)}
                        </p>
                      </button>
                    </li>
                  ))
                : filteredWithdrawals.map((withdrawal) => (
                    <li key={withdrawal.id}>
                      <button
                        type="button"
                        onClick={() => onEditWithdrawal(withdrawal)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] active:bg-white/[0.05]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold">{withdrawal.person}</p>
                          <p className="mt-0.5 truncate text-[11.5px] text-muted">
                            {formatDateShort(withdrawal.date)}
                            {withdrawal.note ? ` · ${withdrawal.note}` : ''}
                          </p>
                        </div>
                        <p className="num shrink-0 text-[15px] font-semibold text-brand">
                          −{formatCOP(withdrawal.amount)}
                        </p>
                      </button>
                    </li>
                  ))}
            </ul>
          </div>
        </>
      ) : (
        <>
          <Empty
            icon={isExpenses ? <Receipt size={22} /> : <Wallet size={22} />}
            title={emptyTitle}
            description={emptyDescription}
          />
          {hasAnyInMode && month !== 'all' ? (
            <Button variant="soft" className="w-full" onClick={() => setMonth('all')}>
              Ver todos los meses
            </Button>
          ) : null}
        </>
      )}
    </div>
  )
}
