import { useMemo, useState } from 'react'
import { Download, Gauge, Loader2, Plus, Receipt, Settings } from 'lucide-react'
import { useApp } from '../data/store'
import {
  computeTotals,
  dataForMonth,
  latestWork,
  monthsWithData,
  sortWorksDesc,
} from '../domain/calc'
import {
  currentMonthKey,
  formatCOP,
  formatDateShort,
  formatHours,
  formatOdometer,
} from '../domain/format'
import type { Work } from '../domain/types'
import { exportBackupFile } from '../lib/files'
import { cn } from '../lib/cn'
import { useToast } from '../components/toast'
import { PaymentToggleButton } from '../components/PaymentStatus'
import { Button, MonthPicker, StatCard } from '../components/ui'

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

export function Home({
  onNewWork,
  onNewExpense,
  onOpenSettings,
  onSeeAllWorks,
  onEditWork,
}: {
  onNewWork: () => void
  onNewExpense: () => void
  onOpenSettings: () => void
  onSeeAllWorks: () => void
  onEditWork: (work: Work) => void
}) {
  const { data, updateSettings } = useApp()
  const { works, expenses, withdrawals, settings } = data
  const { showToast } = useToast()
  const [month, setMonth] = useState(currentMonthKey)
  const [backingUp, setBackingUp] = useState(false)

  const allTotals = useMemo(
    () => computeTotals(works, expenses, withdrawals),
    [works, expenses, withdrawals],
  )
  const monthTotals = useMemo(() => {
    const scoped = dataForMonth(data, month)
    return computeTotals(scoped.works, scoped.expenses, scoped.withdrawals)
  }, [data, month])
  const allMonths = useMemo(
    () => monthsWithData([...works, ...expenses, ...withdrawals]),
    [works, expenses, withdrawals],
  )
  const recentWorks = useMemo(() => sortWorksDesc(works).slice(0, 3), [works])
  const lastWork = useMemo(() => latestWork(works), [works])

  const hasData = works.length + expenses.length + withdrawals.length > 0
  const daysSinceBackup = settings.lastBackupAt
    ? Math.floor((Date.now() - settings.lastBackupAt) / (24 * 60 * 60 * 1000))
    : null
  const backupDue =
    hasData && (settings.lastBackupAt === null || Date.now() - settings.lastBackupAt >= SEVEN_DAYS_MS)

  const handleBackup = async () => {
    if (backingUp) return
    setBackingUp(true)
    try {
      const result = await exportBackupFile(data)
      if (result === 'cancelled') return
      await updateSettings({ lastBackupAt: Date.now() })
      showToast(result === 'shared' ? 'Respaldo listo' : 'Respaldo descargado')
    } catch (error) {
      console.error(error)
      showToast('No se pudo crear el respaldo', 'error')
    } finally {
      setBackingUp(false)
    }
  }

  const weekCount = monthTotals.workCount

  return (
    <div className="space-y-4 pt-1">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="label truncate">{settings.machineName}</p>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight">Resumen</h1>
        </div>
        <button
          type="button"
          aria-label="Ajustes"
          onClick={onOpenSettings}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2/70 text-muted transition hover:border-brand/40 hover:text-brand active:scale-95"
        >
          <Settings size={19} />
        </button>
      </header>

      <section className="relative overflow-hidden rounded-3xl border border-brand/25 bg-gradient-to-br from-surface-2/95 via-surface to-ink p-5 shadow-xl shadow-black/30">
        <div className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-brand/10 blur-3xl" />
        <div className="relative">
          <p className="label text-brand-soft/80">Capital de la máquina</p>
          <p
            className={cn(
              'num mt-2 text-[clamp(28px,9vw,34px)] font-bold leading-none tracking-tight',
              allTotals.balance < 0 ? 'text-danger' : 'text-text',
            )}
          >
            {formatCOP(allTotals.balance)}
          </p>
          <p className="mt-2 text-[11.5px] text-muted">Ingresos − gastos − retiros · todo el historial</p>

          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5 border-t border-line/70 pt-4">
            <MiniStat label="Ingresos" value={formatCOP(allTotals.income)} dot="bg-mint" />
            <MiniStat label="Gastos" value={formatCOP(allTotals.expenses)} dot="bg-danger" />
            <MiniStat label="Retiros" value={formatCOP(allTotals.withdrawals)} dot="bg-brand" />
            <MiniStat label="Horas" value={formatHours(allTotals.hours)} dot="bg-info" />
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-brand/20 bg-brand/[0.06] px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-brand-soft/80">
                Por cobrar
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">
                {allTotals.pendingCount > 0
                  ? `${allTotals.pendingCount} trabajo${allTotals.pendingCount === 1 ? '' : 's'} pendiente${allTotals.pendingCount === 1 ? '' : 's'}`
                  : 'Todo cobrado'}
              </p>
            </div>
            <p
              className={cn(
                'num shrink-0 text-[15px] font-bold',
                allTotals.pendingCount > 0 ? 'text-brand-soft' : 'text-mint',
              )}
            >
              {formatCOP(allTotals.pendingIncome)}
            </p>
          </div>

          {lastWork ? (
            <p className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border-t border-line/70 pt-3 text-[11.5px] text-muted">
              <Gauge size={13} className="shrink-0 text-brand" />
              Último odómetro:
              <span className="num font-semibold text-text">{formatOdometer(lastWork.odometerEnd)}</span>
              <span className="text-muted/70">· {formatDateShort(lastWork.date)}</span>
            </p>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        <Button variant="primary" className="w-full px-2.5 py-3.5 text-[14px]" onClick={onNewWork}>
          <Plus size={17} />
          Nuevo trabajo
        </Button>
        <Button variant="soft" className="w-full px-2.5 py-3.5 text-[14px]" onClick={onNewExpense}>
          <Receipt size={16} className="text-danger" />
          Nuevo gasto
        </Button>
      </div>

      {backupDue ? (
        <section className="flex items-center gap-3 rounded-2xl border border-brand/25 bg-brand/[0.08] px-4 py-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
            <Download size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold leading-snug text-brand-soft">
              {daysSinceBackup === null
                ? 'Aún no has respaldado tus datos'
                : `Llevas ${daysSinceBackup} días sin respaldar`}
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
              Descarga un respaldo y guárdalo en Google Drive, WhatsApp o tu correo.
            </p>
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => void handleBackup()}
            disabled={backingUp}
            className="shrink-0 px-3"
          >
            {backingUp ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Respaldar
          </Button>
        </section>
      ) : null}

      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Este mes</h2>
          <MonthPicker value={month} onChange={setMonth} months={allMonths} />
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <StatCard label="Ingresos" value={formatCOP(monthTotals.income)} valueClass="text-mint" />
          <StatCard label="Gastos" value={formatCOP(monthTotals.expenses)} valueClass="text-danger" />
          <StatCard label="Retiros" value={formatCOP(monthTotals.withdrawals)} valueClass="text-brand-soft" />
          <StatCard
            label="Balance"
            value={formatCOP(monthTotals.balance)}
            valueClass={monthTotals.balance < 0 ? 'text-danger' : 'text-text'}
            emphasis
          />
        </div>
        <p className="mt-3 text-[12px] text-muted">
          {weekCount === 0
            ? 'Sin trabajos en este mes.'
            : `${weekCount} trabajo${weekCount === 1 ? '' : 's'} · ${formatHours(monthTotals.hours)}`}
        </p>
        {weekCount > 0 ? (
          <p className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-brand/15 bg-brand/[0.05] px-2.5 py-1.5 text-[11.5px]">
            <span className="text-muted">
              Por cobrar este mes ({monthTotals.pendingCount})
            </span>
            <span
              className={cn(
                'num font-semibold',
                monthTotals.pendingCount > 0 ? 'text-brand-soft' : 'text-mint',
              )}
            >
              {formatCOP(monthTotals.pendingIncome)}
            </span>
          </p>
        ) : null}
      </section>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h2 className="text-[15px] font-semibold">Últimos trabajos</h2>
          {recentWorks.length > 0 ? (
            <button
              type="button"
              onClick={onSeeAllWorks}
              className="text-[12px] font-semibold text-brand transition hover:text-brand-soft"
            >
              Ver todos
            </button>
          ) : null}
        </div>
        {recentWorks.length === 0 ? (
          <p className="px-4 pb-5 text-[13px] leading-relaxed text-muted">
            Cuando registres tu primer trabajo aparecerá aquí con su total. Toca «Nuevo trabajo» para
            empezar.
          </p>
        ) : (
          <ul className="divide-y divide-line/70">
            {recentWorks.map((work) => (
              <li
                key={work.id}
                className="relative flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.03] active:bg-white/[0.05]"
              >
                <button
                  type="button"
                  onClick={() => onEditWork(work)}
                  className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                >
                  <p className="truncate text-[14px] font-semibold">{work.client}</p>
                  <p className="num mt-0.5 text-[11.5px] text-muted">
                    {formatDateShort(work.date)} · {formatHours(work.hours)} · {formatCOP(work.rate)}/h
                  </p>
                </button>
                <div className="relative z-10 flex shrink-0 flex-col items-end gap-1.5">
                  <p className="num pointer-events-none text-[14px] font-semibold text-brand-soft">
                    {formatCOP(work.amount)}
                  </p>
                  <PaymentToggleButton work={work} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function MiniStat({ label, value, dot }: { label: string; value: string; dot: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.13em] text-muted">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot)} />
        {label}
      </p>
      <p className="num mt-1 truncate text-[14px] font-semibold text-text">{value}</p>
    </div>
  )
}
