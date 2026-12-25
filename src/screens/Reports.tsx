import { useMemo, useState } from 'react'
import { FileSpreadsheet, Loader2 } from 'lucide-react'
import { useApp } from '../data/store'
import {
  aggregateMonths,
  categoryTotals,
  clientSummaries,
  computeTotals,
  dataForMonth,
  pickReportMonth,
} from '../domain/calc'
import type { ExportScope } from '../domain/excel'
import { currentMonthKey, formatCOP, formatHours } from '../domain/format'
import { exportExcelFile } from '../lib/files'
import { useToast } from '../components/toast'
import { Button, MonthPicker, StatCard } from '../components/ui'

export function ReportsScreen() {
  const { data } = useApp()
  const { showToast } = useToast()
  const [month, setMonth] = useState(() => pickReportMonth(data, currentMonthKey()))
  const [exporting, setExporting] = useState<'month' | 'all' | null>(null)

  const allMonths = useMemo(() => aggregateMonths(data).map((item) => item.month), [data])
  const scoped = useMemo(() => dataForMonth(data, month), [data, month])
  const totals = useMemo(
    () => computeTotals(scoped.works, scoped.expenses, scoped.withdrawals),
    [scoped],
  )
  const clients = useMemo(
    () =>
      [...clientSummaries(scoped.works)].sort(
        (a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es'),
      ),
    [scoped.works],
  )
  const categories = useMemo(() => categoryTotals(scoped.expenses), [scoped.expenses])

  const runExport = async (scope: ExportScope, key: 'month' | 'all') => {
    if (exporting) return
    setExporting(key)
    try {
      const result = await exportExcelFile(data, scope)
      if (result === 'cancelled') return
      showToast(result === 'shared' ? 'Excel listo para compartir' : 'Excel descargado')
    } catch (error) {
      console.error(error)
      showToast('No se pudo generar el Excel', 'error')
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="space-y-4 pt-1">
      <header>
        <p className="label">Contabilidad</p>
        <h1 className="mt-0.5 text-[22px] font-bold tracking-tight">Reportes</h1>
      </header>

      <div className="card p-2.5">
        <MonthPicker
          value={month}
          onChange={setMonth}
          months={allMonths}
          className="flex w-full"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <StatCard label="Ingresos" value={formatCOP(totals.income)} valueClass="text-mint" />
        <StatCard label="Gastos" value={formatCOP(totals.expenses)} valueClass="text-danger" />
        <StatCard label="Retiros" value={formatCOP(totals.withdrawals)} valueClass="text-brand-soft" />
        <StatCard
          label="Balance del mes"
          value={formatCOP(totals.balance)}
          valueClass={totals.balance < 0 ? 'text-danger' : 'text-brand'}
          emphasis
        />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <StatCard label="Recaudado" value={formatCOP(totals.paidIncome)} valueClass="text-mint" />
        <StatCard
          label="Por cobrar"
          value={formatCOP(totals.pendingIncome)}
          valueClass={totals.pendingIncome > 0 ? 'text-brand-soft' : 'text-mint'}
          emphasis={totals.pendingIncome > 0}
        />
      </div>
      <p className="-mt-1 text-[12px] text-muted">
        {totals.workCount} trabajo{totals.workCount === 1 ? '' : 's'} · {formatHours(totals.hours)}
        {totals.expenseCount > 0
          ? ` · ${totals.expenseCount} gasto${totals.expenseCount === 1 ? '' : 's'}`
          : ''}
        {totals.withdrawalCount > 0
          ? ` · ${totals.withdrawalCount} retiro${totals.withdrawalCount === 1 ? '' : 's'}`
          : ''}
        {totals.workCount > 0
          ? ` · ${totals.pendingCount} pendiente${totals.pendingCount === 1 ? '' : 's'} de pago`
          : ''}
      </p>

      <section className="card p-4">
        <h2 className="text-[15px] font-semibold">Ingresos por cliente</h2>
        {clients.length === 0 ? (
          <p className="mt-2 text-[13px] text-muted">Sin trabajos en este mes.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {clients.map((client) => (
              <li
                key={client.key}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium">{client.name}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {client.works} trabajo{client.works === 1 ? '' : 's'} ·{' '}
                    {formatHours(client.hours)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="num text-[14px] font-semibold">{formatCOP(client.amount)}</p>
                  {client.pendingCount > 0 ? (
                    <p className="num mt-0.5 text-[10.5px] font-medium text-brand-soft">
                      Por cobrar {formatCOP(client.pendingAmount)}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[10.5px] font-medium text-mint">Al día</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4">
        <h2 className="text-[15px] font-semibold">Gastos por categoría</h2>
        {categories.length === 0 ? (
          <p className="mt-2 text-[13px] text-muted">Sin gastos en este mes.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {categories.map((category) => (
              <li
                key={category.category}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium">{category.category}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {category.count} gasto{category.count === 1 ? '' : 's'}
                  </p>
                </div>
                <p className="num shrink-0 text-[14px] font-semibold text-danger">
                  {formatCOP(category.amount)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2.5 p-4">
        <div>
          <h2 className="text-[15px] font-semibold">Exportar</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Genera un archivo de Excel con hojas de Resumen, Ingresos, Gastos, Retiros y Clientes.
          </p>
        </div>
        <Button
          variant="primary"
          className="w-full"
          disabled={exporting !== null}
          onClick={() => void runExport({ kind: 'month', month }, 'month')}
        >
          {exporting === 'month' ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <FileSpreadsheet size={16} />
          )}
          {exporting === 'month' ? 'Generando Excel…' : 'Exportar este mes a Excel'}
        </Button>
        <Button
          variant="soft"
          className="w-full"
          disabled={exporting !== null}
          onClick={() => void runExport({ kind: 'all' }, 'all')}
        >
          {exporting === 'all' ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <FileSpreadsheet size={16} />
          )}
          {exporting === 'all' ? 'Generando Excel…' : 'Exportar todo a Excel'}
        </Button>
      </section>
    </div>
  )
}
