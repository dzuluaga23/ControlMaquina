import { useMemo, useState, type FormEvent } from 'react'
import { Check, Loader2, TriangleAlert } from 'lucide-react'
import { useApp } from '../data/store'
import {
  clientKey,
  clientSummaries,
  computeAmount,
  computeHours,
  newId,
  normalizeClientName,
  previousWorkBefore,
  rateOptions,
} from '../domain/calc'
import {
  formatCOP,
  formatDecimal,
  formatHours,
  isValidDateISO,
  parseDecimalInput,
  todayISO,
} from '../domain/format'
import { WORK_STATUS_LABELS } from '../domain/constants'
import type { Work, WorkStatus } from '../domain/types'
import { cn } from '../lib/cn'
import { useToast } from './toast'
import { Button, ConfirmDeleteButton, Segmented, Sheet } from './ui'

export function WorkSheet({ work, onClose }: { work: Work | null; onClose: () => void }) {
  const { data, saveWork, deleteWork } = useApp()
  const { works, settings } = data
  const { showToast } = useToast()
  const isEdit = work !== null

  const [createdAt] = useState(() => work?.createdAt ?? Date.now())
  const [date, setDate] = useState(() => work?.date ?? todayISO())
  const [client, setClient] = useState(() => work?.client ?? '')
  const [odometerStart, setOdometerStart] = useState(() => {
    if (work) return formatDecimal(work.odometerStart)
    const previous = previousWorkBefore(works, todayISO(), createdAt)
    return previous ? formatDecimal(previous.odometerEnd) : ''
  })
  const [odometerEnd, setOdometerEnd] = useState(() => (work ? formatDecimal(work.odometerEnd) : ''))
  const [startTouched, setStartTouched] = useState(isEdit)
  const [rate, setRate] = useState(() => work?.rate ?? settings.lastRate ?? settings.rates[0] ?? 130000)
  const [status, setStatus] = useState<WorkStatus>(() => work?.status ?? 'pending')
  const [note, setNote] = useState(() => work?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const clients = useMemo(() => clientSummaries(works), [works])
  const query = clientKey(client)
  const suggestions = useMemo(
    () =>
      clients
        .filter((item) => item.key !== query && (!query || item.key.includes(query)))
        .slice(0, 8),
    [clients, query],
  )

  const parsedStart = parseDecimalInput(odometerStart)
  const parsedEnd = parseDecimalInput(odometerEnd)

  let hours: number | null = null
  let amount: number | null = null
  let calcMessage = 'Escribe los odómetros para calcular las horas y el total.'
  let calcError = false

  if (odometerStart.trim() !== '' && parsedStart === null) {
    calcError = true
    calcMessage = 'Revisa el odómetro inicial: usa solo números (ej. 110,1).'
  } else if (odometerEnd.trim() !== '' && parsedEnd === null) {
    calcError = true
    calcMessage = 'Revisa el odómetro final: usa solo números (ej. 117,7).'
  } else if (parsedStart !== null && parsedEnd !== null) {
    if (parsedEnd <= parsedStart) {
      calcError = true
      calcMessage = 'El odómetro final debe ser mayor que el inicial.'
    } else {
      hours = computeHours(parsedStart, parsedEnd)
      amount = computeAmount(hours, rate)
      calcMessage = ''
    }
  }

  const previous = useMemo(
    () => previousWorkBefore(works, date, work?.createdAt ?? createdAt, work?.id),
    [works, date, work, createdAt],
  )

  const warnings: string[] = []
  if (hours !== null) {
    if (hours > 24) {
      warnings.push(`Más de 24 horas en un solo día (${formatHours(hours)}). Revisa los odómetros.`)
    }
    if (parsedStart !== null && previous && parsedStart < previous.odometerEnd - 0.0001) {
      warnings.push(
        `El odómetro inicial (${formatDecimal(parsedStart)}) es menor que el final anterior (${formatDecimal(previous.odometerEnd)}).`,
      )
    }
  }

  const rateHint = (() => {
    if (!client.trim()) return null
    const saved = settings.clientRates[clientKey(client)]
    if (saved && saved === rate) return 'Tarifa habitual del cliente'
    return null
  })()

  const handleDateChange = (value: string) => {
    setDate(value)
    setError(null)
    if (!isEdit && !startTouched) {
      const prev = previousWorkBefore(works, value, createdAt)
      setOdometerStart(prev ? formatDecimal(prev.odometerEnd) : '')
    }
  }

  const applyClient = (name: string, updateRate: boolean) => {
    setClient(name)
    setError(null)
    if (!updateRate) return
    const saved = settings.clientRates[clientKey(name)]
    if (saved && settings.rates.includes(saved)) setRate(saved)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const clientName = normalizeClientName(client)
    if (!clientName) {
      setError('Escribe el nombre del cliente o de la obra.')
      return
    }
    if (!isValidDateISO(date)) {
      setError('Elige una fecha válida.')
      return
    }
    if (parsedStart === null) {
      setError('Escribe un odómetro inicial válido (ej. 110,1).')
      return
    }
    if (parsedEnd === null) {
      setError('Escribe un odómetro final válido (ej. 117,7).')
      return
    }
    if (parsedEnd <= parsedStart) {
      setError('El odómetro final debe ser mayor que el inicial.')
      return
    }
    if (!(rate > 0)) {
      setError('Elige una tarifa por hora.')
      return
    }

    const computedHours = computeHours(parsedStart, parsedEnd)
    const trimmedNote = note.trim()
    const nextWork: Work = {
      id: work?.id ?? newId(),
      date,
      client: clientName,
      odometerStart: parsedStart,
      odometerEnd: parsedEnd,
      hours: computedHours,
      rate,
      amount: computeAmount(computedHours, rate),
      status,
      createdAt: work?.createdAt ?? createdAt,
      updatedAt: Date.now(),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    }

    setSaving(true)
    setError(null)
    try {
      await saveWork(nextWork)
      showToast(isEdit ? 'Trabajo actualizado' : 'Trabajo guardado')
      onClose()
    } catch (saveError) {
      console.error(saveError)
      setError('No se pudo guardar. Inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!work) return
    setSaving(true)
    setError(null)
    try {
      await deleteWork(work.id)
      showToast('Trabajo eliminado')
      onClose()
    } catch (deleteError) {
      console.error(deleteError)
      setError('No se pudo eliminar. Inténtalo de nuevo.')
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isEdit ? 'Editar trabajo' : 'Nuevo trabajo'}
      subtitle="Un mismo cliente puede tener trabajos en varios días."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="work-date" className="label">
              Fecha
            </label>
            {date !== todayISO() ? (
              <button
                type="button"
                onClick={() => handleDateChange(todayISO())}
                className="text-[11.5px] font-semibold text-brand transition hover:text-brand-soft"
              >
                Usar hoy
              </button>
            ) : null}
          </div>
          <input
            id="work-date"
            type="date"
            value={date}
            onChange={(event) => handleDateChange(event.target.value)}
            className="field num"
          />
          <p className="mt-1 text-[11px] text-muted">
            Se puede cambiar: elige la fecha real aunque lo registres después.
          </p>
        </div>

        <div>
          <label className="block">
            <span className="label mb-1.5 block">Cliente u obra</span>
            <input
              type="text"
              value={client}
              onChange={(event) => applyClient(event.target.value, true)}
              placeholder="Ej.: Obra Batallón"
              autoComplete="off"
              autoCapitalize="words"
              maxLength={80}
              className="field"
            />
          </label>
          {suggestions.length > 0 ? (
            <div className="mt-2">
              <p className="mb-1.5 text-[11px] text-muted">{query ? 'Coincidencias' : 'Clientes recientes'}</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => applyClient(item.name, true)}
                    className="max-w-full truncate rounded-full border border-line bg-surface-2/70 px-2.5 py-1.5 text-[12px] font-medium text-text transition hover:border-brand/40 hover:text-brand active:scale-95"
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label mb-1.5 block">Odómetro inicial</span>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={odometerStart}
                onChange={(event) => {
                  setStartTouched(true)
                  setOdometerStart(event.target.value)
                  setError(null)
                }}
                placeholder="110,1"
                className="field num pr-8"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted">
                h
              </span>
            </div>
          </label>
          <label className="block">
            <span className="label mb-1.5 block">Odómetro final</span>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={odometerEnd}
                onChange={(event) => {
                  setOdometerEnd(event.target.value)
                  setError(null)
                }}
                placeholder="117,7"
                className="field num pr-8"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted">
                h
              </span>
            </div>
          </label>
        </div>
        {!startTouched && !isEdit ? (
          <p className="-mt-2 text-[11px] leading-snug text-muted">
            El odómetro inicial se llena con el último final; puedes cambiarlo.
          </p>
        ) : null}

        <div
          className={cn(
            'rounded-2xl border p-4',
            calcError ? 'border-danger/30 bg-danger/5' : 'border-brand/25 bg-brand/[0.07]',
          )}
        >
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="label">Total del trabajo</p>
              <p
                className={cn(
                  'num mt-1 text-[28px] font-bold leading-none tracking-tight',
                  amount !== null ? 'text-brand' : 'text-muted',
                )}
              >
                {amount !== null ? formatCOP(amount) : '—'}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="label">Horas</p>
              <p className="num mt-1 text-[18px] font-semibold leading-none text-text">
                {hours !== null ? formatHours(hours) : '—'}
              </p>
            </div>
          </div>
          <p
            className={cn(
              'mt-2.5 text-[12px] leading-snug',
              calcError ? 'text-danger' : 'text-muted',
            )}
          >
            {hours !== null && amount !== null
              ? `${formatHours(hours)} × ${formatCOP(rate)}/h`
              : calcMessage}
          </p>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="label">Tarifa por hora</span>
            {rateHint ? <span className="text-[11px] text-muted">{rateHint}</span> : null}
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tarifa por hora">
            {rateOptions(settings, rate).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={rate === option}
                onClick={() => {
                  setRate(option)
                  setError(null)
                }}
                className={cn(
                  'num rounded-xl border px-3 py-3 text-[16px] font-bold transition active:scale-[0.98]',
                  rate === option
                    ? 'border-brand bg-brand text-ink shadow-lg shadow-brand/20'
                    : 'border-line bg-ink/60 text-text hover:border-white/20',
                )}
              >
                {formatCOP(option)}
                <span className="ml-0.5 text-[11px] font-semibold opacity-70">/h</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="label mb-1.5 block">Estado de cobro</span>
          <Segmented<WorkStatus>
            options={[
              { value: 'pending', label: WORK_STATUS_LABELS.pending },
              { value: 'paid', label: WORK_STATUS_LABELS.paid },
            ]}
            value={status}
            onChange={(value) => {
              setStatus(value)
              setError(null)
            }}
          />
          <p className="mt-1.5 text-[11px] leading-snug text-muted">
            {status === 'paid'
              ? 'Marca el trabajo como pagado cuando el cliente ya te pagó.'
              : 'Pendiente de pago: puedes incluirlo en la cuenta de cobro del cliente.'}
          </p>
        </div>

        <label className="block">
          <span className="label mb-1.5 block">Nota (opcional)</span>
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={160}
            placeholder="Ej.: finca, obra, observaciones"
            className="field"
          />
        </label>

        {warnings.map((warning) => (
          <p
            key={warning}
            className="flex items-start gap-2 rounded-xl border border-brand/25 bg-brand/10 px-3 py-2.5 text-[12px] leading-snug text-brand-soft"
          >
            <TriangleAlert size={15} className="mt-0.5 shrink-0" />
            <span>{warning}</span>
          </p>
        ))}

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-[13px] font-medium text-danger"
          >
            {error}
          </p>
        ) : null}

        <div className="space-y-2 pt-1">
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={saving}>
            {saving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
            {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Guardar trabajo'}
          </Button>
          {work ? (
            <ConfirmDeleteButton
              label="Eliminar trabajo"
              onConfirm={handleDelete}
              disabled={saving}
            />
          ) : null}
        </div>
      </form>
    </Sheet>
  )
}
