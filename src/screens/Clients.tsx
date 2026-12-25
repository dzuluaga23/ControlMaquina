import { useMemo } from 'react'
import { FileText, Users } from 'lucide-react'
import { useApp } from '../data/store'
import { clientSummaries } from '../domain/calc'
import { formatCOP, formatDateShort, formatHours } from '../domain/format'
import { Button, Empty } from '../components/ui'

export function ClientsScreen({
  onSelectClient,
  onNewInvoice,
}: {
  onSelectClient: (name: string) => void
  onNewInvoice: (name: string) => void
}) {
  const { data } = useApp()
  const { works, settings } = data
  const summaries = useMemo(() => clientSummaries(works), [works])

  return (
    <div className="space-y-4 pt-1">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label">Historial</p>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight">Clientes</h1>
        </div>
        {summaries.length > 0 ? (
          <span className="chip shrink-0">
            {summaries.length} cliente{summaries.length === 1 ? '' : 's'}
          </span>
        ) : null}
      </header>

      {summaries.length === 0 ? (
        <Empty
          icon={<Users size={22} />}
          title="Aún no hay clientes"
          description="Los clientes aparecen automáticamente cuando registras un trabajo con su nombre u obra."
        />
      ) : (
        <>
          <p className="text-[12.5px] leading-snug text-muted">
            Toca un cliente para ver todos sus trabajos y editarlos, o crea su cuenta de cobro en
            PDF eligiendo qué trabajos incluir.
          </p>
          <div className="card overflow-hidden">
            <ul className="divide-y divide-line/70">
              {summaries.map((summary) => {
                const rate = settings.clientRates[summary.key] ?? summary.lastRate
                return (
                  <li key={summary.key} className="flex items-start gap-2 p-3">
                    <button
                      type="button"
                      onClick={() => onSelectClient(summary.name)}
                      className="min-w-0 flex-1 rounded-xl px-1 py-0.5 text-left transition hover:bg-white/[0.03] active:bg-white/[0.05]"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="truncate text-[15px] font-semibold">{summary.name}</p>
                        <span className="chip border-brand/20 bg-brand/10 text-brand-soft">
                          {formatCOP(rate)}/h
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px] leading-snug text-muted">
                        {summary.works} trabajo{summary.works === 1 ? '' : 's'} ·{' '}
                        {formatHours(summary.hours)} · último {formatDateShort(summary.lastDate)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="num text-[14.5px] font-semibold text-brand-soft">
                          {formatCOP(summary.amount)}
                        </p>
                        {summary.pendingCount > 0 ? (
                          <span className="chip border-brand/25 bg-brand/10 px-2 py-0.5 text-[10.5px] text-brand-soft">
                            Por cobrar {formatCOP(summary.pendingAmount)}
                          </span>
                        ) : (
                          <span className="chip border-mint/25 bg-mint/10 px-2 py-0.5 text-[10.5px] text-mint">
                            Al día
                          </span>
                        )}
                      </div>
                    </button>
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => onNewInvoice(summary.name)}
                      aria-label={`Cuenta de cobro de ${summary.name}`}
                      className="shrink-0 whitespace-nowrap px-2.5 py-2 text-[12px]"
                    >
                      <FileText size={14} />
                      Cuenta de cobro
                    </Button>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
