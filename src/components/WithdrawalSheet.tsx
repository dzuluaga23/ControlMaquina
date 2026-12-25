import { useMemo, useState, type FormEvent } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useApp } from '../data/store'
import { newId, sortByDateDesc } from '../domain/calc'
import { isValidDateISO, todayISO } from '../domain/format'
import type { Withdrawal } from '../domain/types'
import { useToast } from './toast'
import { Button, ConfirmDeleteButton, MoneyInput, Sheet } from './ui'

export function WithdrawalSheet({
  withdrawal,
  onClose,
}: {
  withdrawal: Withdrawal | null
  onClose: () => void
}) {
  const { data, saveWithdrawal, deleteWithdrawal } = useApp()
  const { withdrawals } = data
  const { showToast } = useToast()
  const isEdit = withdrawal !== null

  const [createdAt] = useState(() => withdrawal?.createdAt ?? Date.now())
  const [date, setDate] = useState(() => withdrawal?.date ?? todayISO())
  const [person, setPerson] = useState(() => withdrawal?.person ?? '')
  const [amount, setAmount] = useState(() => withdrawal?.amount ?? 0)
  const [note, setNote] = useState(() => withdrawal?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const people = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const item of sortByDateDesc(withdrawals)) {
      const key = item.person.toLocaleLowerCase('es-CO')
      if (!seen.has(key)) {
        seen.add(key)
        list.push(item.person)
      }
    }
    return list
  }, [withdrawals])

  const query = person.trim().toLocaleLowerCase('es-CO')
  const suggestions = useMemo(
    () =>
      people
        .filter((name) => name.toLocaleLowerCase('es-CO') !== query)
        .filter((name) => !query || name.toLocaleLowerCase('es-CO').includes(query))
        .slice(0, 8),
    [people, query],
  )

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const personName = person.trim().replace(/\s+/g, ' ').slice(0, 80)
    if (!personName) {
      setError('Escribe la persona o el concepto del retiro (ej. Papá, Juan).')
      return
    }
    if (!isValidDateISO(date)) {
      setError('Elige una fecha válida.')
      return
    }
    const amountValue = Math.round(amount)
    if (!(amountValue > 0)) {
      setError('Escribe un monto mayor a $0.')
      return
    }

    const trimmedNote = note.trim().slice(0, 200)
    const nextWithdrawal: Withdrawal = {
      id: withdrawal?.id ?? newId(),
      date,
      person: personName,
      amount: amountValue,
      createdAt: withdrawal?.createdAt ?? createdAt,
      updatedAt: Date.now(),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    }

    setSaving(true)
    setError(null)
    try {
      await saveWithdrawal(nextWithdrawal)
      showToast(isEdit ? 'Retiro actualizado' : 'Retiro guardado')
      onClose()
    } catch (saveError) {
      console.error(saveError)
      setError('No se pudo guardar. Inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!withdrawal) return
    setSaving(true)
    setError(null)
    try {
      await deleteWithdrawal(withdrawal.id)
      showToast('Retiro eliminado')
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
      title={isEdit ? 'Editar retiro' : 'Nuevo retiro'}
      subtitle="Pago o adelanto que sale de la máquina. Se resta aparte de los gastos."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="withdrawal-date" className="label">
              Fecha
            </label>
            {date !== todayISO() ? (
              <button
                type="button"
                onClick={() => {
                  setDate(todayISO())
                  setError(null)
                }}
                className="text-[11.5px] font-semibold text-brand transition hover:text-brand-soft"
              >
                Usar hoy
              </button>
            ) : null}
          </div>
          <input
            id="withdrawal-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value)
              setError(null)
            }}
            className="field num"
          />
        </div>

        <div>
          <label className="block">
            <span className="label mb-1.5 block">Persona o concepto</span>
            <input
              type="text"
              value={person}
              onChange={(event) => {
                setPerson(event.target.value)
                setError(null)
              }}
              placeholder="Ej.: Papá, Juan, adelanto"
              autoComplete="off"
              autoCapitalize="words"
              maxLength={80}
              className="field"
            />
          </label>
          {suggestions.length > 0 ? (
            <div className="mt-2">
              <p className="mb-1.5 text-[11px] text-muted">{query ? 'Coincidencias' : 'Recientes'}</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setPerson(name)
                      setError(null)
                    }}
                    className="max-w-full truncate rounded-full border border-line bg-surface-2/70 px-2.5 py-1.5 text-[12px] font-medium text-text transition hover:border-brand/40 hover:text-brand active:scale-95"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <MoneyInput
          label="Monto"
          value={amount}
          onChange={(value) => {
            setAmount(value)
            setError(null)
          }}
        />

        <label className="block">
          <span className="label mb-1.5 block">Nota (opcional)</span>
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={200}
            placeholder="Ej.: primer pago, semana 2"
            className="field"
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
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={saving}>
            {saving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
            {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Guardar retiro'}
          </Button>
          {withdrawal ? (
            <ConfirmDeleteButton
              label="Eliminar retiro"
              onConfirm={handleDelete}
              disabled={saving}
            />
          ) : null}
        </div>
      </form>
    </Sheet>
  )
}
