import { useMemo, useState, type FormEvent } from 'react'
import { Check, ChevronDown, ChevronUp, FileText, Loader2 } from 'lucide-react'
import { useApp } from '../data/store'
import { clientKey, normalizeClientName, sortWorksDesc } from '../domain/calc'
import {
  formatCOP,
  formatDateShort,
  formatHours,
  isValidDateISO,
  todayISO,
} from '../domain/format'
import {
  buildInvoicePdfBlob,
  defaultInvoiceNumber,
  invoiceFileName,
  invoiceTotals,
  pickInvoiceWorks,
} from '../domain/invoice'
import type { InvoiceIssuer } from '../domain/types'
import { saveFile } from '../lib/files'
import { cn } from '../lib/cn'
import { useToast } from './toast'
import { PaymentPill } from './PaymentStatus'
import { Button, Sheet } from './ui'

export function InvoiceSheet({
  clientName: rawClientName,
  onClose,
}: {
  clientName: string
  onClose: () => void
}) {
  const { data, updateSettings } = useApp()
  const { works: allWorks, settings } = data
  const { showToast } = useToast()

  const clientName = useMemo(() => normalizeClientName(rawClientName), [rawClientName])
  const key = clientKey(clientName)
  const clientWorks = useMemo(
    () => sortWorksDesc(allWorks.filter((work) => clientKey(work.client) === key)),
    [allWorks, key],
  )

  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(pickInvoiceWorks(clientWorks).map((work) => work.id)),
  )
  const [number, setNumber] = useState(() => defaultInvoiceNumber())
  const [date, setDate] = useState(() => todayISO())
  const [docNumber, setDocNumber] = useState(() => settings.clientDocs[key] ?? '')
  const [observations, setObservations] = useState('')
  const [issuer, setIssuer] = useState<InvoiceIssuer>(() => ({ ...settings.issuer }))
  const [issuerOpen, setIssuerOpen] = useState(() => !settings.issuer.name.trim())
  const [error, setError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)

  const selectedWorks = useMemo(
    () => clientWorks.filter((work) => selected.has(work.id)),
    [clientWorks, selected],
  )
  const totals = useMemo(() => invoiceTotals(selectedWorks), [selectedWorks])
  const pendingCount = useMemo(
    () => clientWorks.filter((work) => work.status !== 'paid').length,
    [clientWorks],
  )

  const setIssuerField = (field: keyof InvoiceIssuer, value: string) => {
    setIssuer((current) => ({ ...current, [field]: value }))
    setError(null)
  }

  const toggleWork = (id: string) => {
    setError(null)
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (generating) return
    setError(null)

    if (!number.trim()) {
      setError('Escribe el número de la cuenta de cobro.')
      return
    }
    if (!isValidDateISO(date)) {
      setError('Elige una fecha válida para la cuenta de cobro.')
      return
    }
    if (selectedWorks.length === 0) {
      setError('Selecciona al menos un trabajo para incluir en la cuenta de cobro.')
      return
    }

    setGenerating(true)
    try {
      const cleanIssuer: InvoiceIssuer = {
        name: issuer.name.trim().slice(0, 80),
        idNumber: issuer.idNumber.trim().slice(0, 40),
        phone: issuer.phone.trim().slice(0, 40),
        paymentInfo: issuer.paymentInfo.trim().slice(0, 400),
      }
      const cleanDoc = docNumber.trim().slice(0, 60)
      const invoiceNumber = number.trim().slice(0, 40)

      const blob = await buildInvoicePdfBlob({
        machineName: settings.machineName,
        clientName,
        clientDoc: cleanDoc,
        invoiceNumber,
        date,
        observations,
        issuer: cleanIssuer,
        works: selectedWorks,
      })

      const result = await saveFile(
        blob,
        invoiceFileName(clientName, date),
        `Cuenta de cobro — ${clientName}`,
      )
      if (result === 'cancelled') return

      const nextDocs = { ...settings.clientDocs }
      if (cleanDoc) nextDocs[key] = cleanDoc
      else delete nextDocs[key]
      try {
        await updateSettings({ issuer: cleanIssuer, clientDocs: nextDocs })
      } catch (settingsError) {
        console.error(settingsError)
      }

      showToast(
        result === 'shared' ? 'Cuenta de cobro lista para compartir' : 'Cuenta de cobro descargada',
      )
      onClose()
    } catch (genError) {
      console.error(genError)
      setError(
        genError instanceof Error && genError.message
          ? genError.message
          : 'No se pudo generar la cuenta de cobro.',
      )
    } finally {
      setGenerating(false)
    }
  }

  return (
    <Sheet
      open
      onClose={() => {
        if (!generating) onClose()
      }}
      title="Cuenta de cobro"
      subtitle={clientName}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="label">Trabajos a incluir</span>
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setSelected(new Set(clientWorks.map((work) => work.id)))
                }}
                className="text-brand transition hover:text-brand-soft"
              >
                Todos
              </button>
              <span className="text-muted">·</span>
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setSelected(new Set())
                }}
                className="text-muted transition hover:text-text"
              >
                Ninguno
              </button>
            </div>
          </div>

          <ul className="space-y-1.5">
            {clientWorks.map((work) => {
              const checked = selected.has(work.id)
              return (
                <li key={work.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleWork(work.id)}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.99]',
                      checked
                        ? 'border-brand/45 bg-brand/[0.08]'
                        : 'border-line bg-ink/40 hover:border-white/15',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border transition',
                        checked
                          ? 'border-brand bg-brand text-ink'
                          : 'border-line bg-ink/60 text-transparent',
                      )}
                    >
                      <Check size={12} strokeWidth={3} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="num text-[12.5px] font-semibold text-text">
                          {formatDateShort(work.date)}
                        </span>
                        <PaymentPill status={work.status} />
                      </span>
                      <span className="mt-1 block text-[11.5px] leading-snug text-muted">
                        {formatHours(work.hours)} × {formatCOP(work.rate)}/h
                        {work.note ? ` · ${work.note}` : ''}
                      </span>
                    </span>
                    <span className="num shrink-0 text-[13px] font-semibold text-brand-soft">
                      {formatCOP(work.amount)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/50 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[11.5px] text-muted">
                {totals.count === 0
                  ? 'Ningún trabajo seleccionado'
                  : `${totals.count} trabajo${totals.count === 1 ? '' : 's'} · ${formatHours(totals.hours)}`}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">
                {pendingCount > 0
                  ? 'Los trabajos pendientes vienen marcados por defecto.'
                  : 'No hay pendientes: se marcaron todos por defecto.'}
              </p>
            </div>
            <p className="num shrink-0 text-right text-[16px] font-bold text-brand">
              {formatCOP(totals.amount)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label mb-1.5 block">Número</span>
            <input
              id="invoice-number"
              type="text"
              value={number}
              onChange={(event) => {
                setNumber(event.target.value)
                setError(null)
              }}
              maxLength={40}
              autoComplete="off"
              className="field num"
            />
          </label>
          <label className="block">
            <span className="label mb-1.5 block">Fecha</span>
            <input
              id="invoice-date"
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value)
                setError(null)
              }}
              className="field num"
            />
          </label>
        </div>

        <label className="block">
          <span className="label mb-1.5 block">Documento / NIT del cliente (opcional)</span>
          <input
            id="invoice-client-doc"
            type="text"
            value={docNumber}
            onChange={(event) => {
              setDocNumber(event.target.value)
              setError(null)
            }}
            maxLength={60}
            autoComplete="off"
            placeholder="Ej.: 900.123.456-7"
            className="field"
          />
        </label>

        <section className="rounded-2xl border border-line bg-ink/40">
          <button
            type="button"
            aria-expanded={issuerOpen}
            onClick={() => setIssuerOpen((value) => !value)}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left"
          >
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-text">
                Datos del emisor
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-muted">
                {issuer.name.trim() ? issuer.name : 'Nombre, documento, teléfono y datos de pago'}
              </span>
            </span>
            {issuerOpen ? (
              <ChevronUp size={16} className="shrink-0 text-muted" />
            ) : (
              <ChevronDown size={16} className="shrink-0 text-muted" />
            )}
          </button>
          {issuerOpen ? (
            <div className="space-y-3 border-t border-line/70 p-3.5">
              <label className="block">
                <span className="label mb-1.5 block">Nombre o razón social</span>
                <input
                  id="invoice-issuer-name"
                  type="text"
                  value={issuer.name}
                  onChange={(event) => setIssuerField('name', event.target.value)}
                  maxLength={80}
                  autoComplete="off"
                  placeholder={settings.machineName}
                  className="field"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="label mb-1.5 block">CC / NIT</span>
                  <input
                    id="invoice-issuer-id"
                    type="text"
                    value={issuer.idNumber}
                    onChange={(event) => setIssuerField('idNumber', event.target.value)}
                    maxLength={40}
                    autoComplete="off"
                    placeholder="Ej.: 1.023.456.789"
                    className="field"
                  />
                </label>
                <label className="block">
                  <span className="label mb-1.5 block">Teléfono</span>
                  <input
                    id="invoice-issuer-phone"
                    type="text"
                    value={issuer.phone}
                    onChange={(event) => setIssuerField('phone', event.target.value)}
                    maxLength={40}
                    autoComplete="off"
                    placeholder="Ej.: 300 123 4567"
                    className="field"
                  />
                </label>
              </div>
              <label className="block">
                <span className="label mb-1.5 block">Datos de pago</span>
                <textarea
                  id="invoice-issuer-payment"
                  rows={2}
                  value={issuer.paymentInfo}
                  onChange={(event) => setIssuerField('paymentInfo', event.target.value)}
                  maxLength={400}
                  placeholder="Ej.: Bancolombia Ahorros 123-456789-01 · Nequi 300 123 4567"
                  className="field min-h-[72px] resize-y py-2.5"
                />
              </label>
              <p className="text-[11px] leading-snug text-muted">
                Se guardan en este dispositivo para tus próximas cuentas de cobro. Si dejas el
                nombre vacío se usará «{settings.machineName}».
              </p>
            </div>
          ) : null}
        </section>

        <label className="block">
          <span className="label mb-1.5 block">Observaciones (opcional)</span>
          <textarea
            id="invoice-observations"
            rows={2}
            value={observations}
            onChange={(event) => setObservations(event.target.value)}
            maxLength={500}
            placeholder="Ej.: pago contra entrega, plazo de 8 días…"
            className="field min-h-[64px] resize-y py-2.5"
          />
        </label>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-[13px] font-medium text-danger"
          >
            {error}
          </p>
        ) : null}

        <div className="space-y-2 pt-1">
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={generating}>
            {generating ? <Loader2 size={17} className="animate-spin" /> : <FileText size={17} />}
            {generating ? 'Generando PDF…' : 'Generar cuenta de cobro (PDF)'}
          </Button>
          <p className="text-center text-[11px] leading-snug text-muted">
            El PDF se descarga o se comparte según tu dispositivo. Nada se envía a internet.
          </p>
        </div>
      </form>
    </Sheet>
  )
}
