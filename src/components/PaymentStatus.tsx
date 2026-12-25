import { useState, type MouseEvent } from 'react'
import { CheckCircle2, Clock3, Loader2 } from 'lucide-react'
import { useApp } from '../data/store'
import { WORK_STATUS_LABELS } from '../domain/constants'
import type { Work, WorkStatus } from '../domain/types'
import { cn } from '../lib/cn'
import { useToast } from './toast'

const PILL_BASE =
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none'

export function statusPillClass(status: WorkStatus): string {
  return status === 'paid'
    ? 'border-mint/30 bg-mint/10 text-mint'
    : 'border-brand/30 bg-brand/10 text-brand-soft'
}

/** Etiqueta visual del estado de cobro (no interactiva). */
export function PaymentPill({ status, className }: { status: WorkStatus; className?: string }) {
  const paid = status === 'paid'
  return (
    <span className={cn(PILL_BASE, statusPillClass(status), className)}>
      {paid ? <CheckCircle2 size={11} /> : <Clock3 size={11} />}
      {paid ? WORK_STATUS_LABELS.paid : WORK_STATUS_LABELS.pending}
    </span>
  )
}

/** Botón rápido para alternar entre Pendiente y Pagado sin abrir el trabajo. */
export function PaymentToggleButton({
  work,
  className,
}: {
  work: Pick<Work, 'id' | 'client' | 'date' | 'status'>
  className?: string
}) {
  const { setWorkStatus } = useApp()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const paid = work.status === 'paid'
  const next: WorkStatus = paid ? 'pending' : 'paid'

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (busy) return
    setBusy(true)
    try {
      await setWorkStatus(work.id, next)
      showToast(
        next === 'paid' ? 'Trabajo marcado como pagado' : 'Trabajo marcado como pendiente',
      )
    } catch (error) {
      console.error(error)
      showToast('No se pudo cambiar el estado de cobro', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={(event) => void handleClick(event)}
      aria-label={`${paid ? 'Pagado' : 'Pendiente'}: marcar como ${paid ? 'pendiente' : 'pagado'} (${work.client}, ${work.date})`}
      title={paid ? 'Tocar para marcar como pendiente' : 'Tocar para marcar como pagado'}
      className={cn(
        PILL_BASE,
        'min-h-[26px] transition active:scale-95 disabled:opacity-60',
        statusPillClass(work.status),
        paid ? 'hover:bg-mint/15' : 'hover:bg-brand/15',
        className,
      )}
    >
      {busy ? (
        <Loader2 size={11} className="animate-spin" />
      ) : paid ? (
        <CheckCircle2 size={11} />
      ) : (
        <Clock3 size={11} />
      )}
      {paid ? WORK_STATUS_LABELS.paid : WORK_STATUS_LABELS.pending}
    </button>
  )
}
