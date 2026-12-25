import { useMemo, useState } from 'react'
import { ClipboardList, Plus, Search, X } from 'lucide-react'
import { useApp } from '../data/store'
import { clientKey, computeTotals, monthsWithData, sortWorksDesc } from '../domain/calc'
import {
  formatCOP,
  formatDateShort,
  formatHours,
  formatOdometer,
} from '../domain/format'
import type { Work } from '../domain/types'
import { Button, Empty, MonthSelect } from '../components/ui'

export function WorksScreen({
  clientFilter,
  onClientFilterChange,
  onNewWork,
  onEditWork,
}: {
  clientFilter: string | null
  onClientFilterChange: (value: string | null) => void
  onNewWork: () => void
  onEditWork: (work: Work) => void
}) {
  const { data } = useApp()
  const { works } = data
  const [month, setMonth] = useState('all')
  const query = clientFilter ?? ''

  const allMonths = useMemo(() => monthsWithData(works), [works])
  const filtered = useMemo(() => {
    const key = clientKey(query)
    return sortWorksDesc(
      works.filter(
        (work) =>
          (month === 'all' || work.date.startsWith(month)) &&
          (!key || clientKey(work.client).includes(key)),
      ),
    )
  }, [works, query, month])
  const totals = useMemo(() => computeTotals(filtered, [], []), [filtered])

  const hasAnyWorks = works.length > 0
  const hasFilters = query.trim() !== '' || month !== 'all'
  const clearFilters = () => {
    onClientFilterChange(null)
    setMonth('all')
  }

  return (
    <div className="space-y-4 pt-1">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="label">Ingresos</p>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight">Trabajos</h1>
        </div>
        <Button variant="primary" onClick={onNewWork} className="shrink-0 px-3 py-2.5 text-[13.5px]">
          <Plus size={16} />
          Nuevo trabajo
        </Button>
      </header>

      <div className="space-y-2.5">
        <div className="relative">
          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => onClientFilterChange(event.target.value || null)}
            placeholder="Buscar cliente u obra…"
            aria-label="Buscar cliente"
            className="field pl-10 pr-11"
          />
          {query ? (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => onClientFilterChange(null)}
              className="absolute right-2.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-text"
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
        <MonthSelect value={month} onChange={setMonth} months={allMonths} />
      </div>

      {filtered.length > 0 ? (
        <>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-2.5">
            <span className="text-[12px] text-muted">
              {filtered.length} trabajo{filtered.length === 1 ? '' : 's'} · {formatHours(totals.hours)}
            </span>
            <span className="num text-[14px] font-semibold text-brand-soft">
              {formatCOP(totals.income)}
            </span>
          </div>

          <div className="card overflow-hidden">
            <ul className="divide-y divide-line/70">
              {filtered.map((work) => (
                <li key={work.id}>
                  <button
                    type="button"
                    onClick={() => onEditWork(work)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] active:bg-white/[0.05]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold">{work.client}</p>
                      <p className="num mt-1 text-[11.5px] leading-snug text-muted">
                        {formatDateShort(work.date)} · {formatOdometer(work.odometerStart)} →{' '}
                        {formatOdometer(work.odometerEnd)}
                      </p>
                      <p className="num mt-0.5 text-[11.5px] text-muted">
                        {formatHours(work.hours)} × {formatCOP(work.rate)}/h
                      </p>
                    </div>
                    <div className="max-w-[42%] shrink-0 text-right">
                      <p className="num text-[15px] font-semibold text-brand-soft">
                        {formatCOP(work.amount)}
                      </p>
                      {work.note ? (
                        <p className="mt-0.5 truncate text-[11px] text-muted">{work.note}</p>
                      ) : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <>
          <Empty
            icon={<ClipboardList size={22} />}
            title={hasAnyWorks ? 'Sin resultados' : 'Aún no hay trabajos'}
            description={
              hasAnyWorks
                ? 'Prueba con otro cliente u otro mes, o limpia los filtros.'
                : 'Registra tu primer trabajo con el odómetro inicial y final; la app calcula las horas y el total.'
            }
          />
          {hasAnyWorks && hasFilters ? (
            <Button variant="soft" className="w-full" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          ) : null}
        </>
      )}
    </div>
  )
}
