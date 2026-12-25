import { useMemo, useState, type FormEvent } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useApp } from '../data/store'
import { DEFAULT_EXPENSE_CATEGORY } from '../domain/constants'
import { expenseCategoryOptions, newId } from '../domain/calc'
import { isValidDateISO, todayISO } from '../domain/format'
import type { Expense } from '../domain/types'
import { cn } from '../lib/cn'
import { useToast } from './toast'
import { Button, ConfirmDeleteButton, MoneyInput, Sheet } from './ui'

export function ExpenseSheet({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { data, saveExpense, deleteExpense } = useApp()
  const { settings } = data
  const { showToast } = useToast()
  const isEdit = expense !== null

  const [createdAt] = useState(() => expense?.createdAt ?? Date.now())
  const [date, setDate] = useState(() => expense?.date ?? todayISO())
  const fallbackCategory = settings.lastExpenseCategory || DEFAULT_EXPENSE_CATEGORY
  const [category, setCategory] = useState(() => expense?.category ?? fallbackCategory)
  const [amount, setAmount] = useState(() => expense?.amount ?? 0)
  const [description, setDescription] = useState(() => expense?.description ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const categories = useMemo(
    () => expenseCategoryOptions(expense?.category ?? fallbackCategory),
    [expense, fallbackCategory],
  )

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isValidDateISO(date)) {
      setError('Elige una fecha válida.')
      return
    }
    if (!category.trim()) {
      setError('Elige una categoría.')
      return
    }
    const amountValue = Math.round(amount)
    if (!(amountValue > 0)) {
      setError('Escribe un monto mayor a $0.')
      return
    }

    const nextExpense: Expense = {
      id: expense?.id ?? newId(),
      date,
      category,
      description: description.trim().slice(0, 200),
      amount: amountValue,
      createdAt: expense?.createdAt ?? createdAt,
      updatedAt: Date.now(),
    }

    setSaving(true)
    setError(null)
    try {
      await saveExpense(nextExpense)
      showToast(isEdit ? 'Gasto actualizado' : 'Gasto guardado')
      onClose()
    } catch (saveError) {
      console.error(saveError)
      setError('No se pudo guardar. Inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!expense) return
    setSaving(true)
    setError(null)
    try {
      await deleteExpense(expense.id)
      showToast('Gasto eliminado')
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
      title={isEdit ? 'Editar gasto' : 'Nuevo gasto'}
      subtitle="Combustible, operador, mantenimiento, repuestos…"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="expense-date" className="label">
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
            id="expense-date"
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
          <span className="label mb-1.5 block">Categoría</span>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={category === item}
                onClick={() => {
                  setCategory(item)
                  setError(null)
                }}
                className={cn(
                  'rounded-xl border px-3 py-2 text-[13px] font-semibold transition active:scale-95',
                  category === item
                    ? 'border-brand bg-brand text-ink'
                    : 'border-line bg-ink/60 text-muted hover:border-white/20 hover:text-text',
                )}
              >
                {item}
              </button>
            ))}
          </div>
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
          <span className="label mb-1.5 block">Detalle (opcional)</span>
          <input
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={200}
            placeholder="Ej.: Tanqueada 1, operador semana 2"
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
            {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Guardar gasto'}
          </Button>
          {expense ? (
            <ConfirmDeleteButton label="Eliminar gasto" onConfirm={handleDelete} disabled={saving} />
          ) : null}
        </div>
      </form>
    </Sheet>
  )
}
