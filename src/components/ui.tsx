import {
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react'
import { cn } from '../lib/cn'
import {
  addMonths,
  currentMonthKey,
  digitsOnly,
  formatInteger,
  formatMonthLabel,
  isValidMonthKey,
} from '../domain/format'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'soft' | 'ghost' | 'danger' | 'accent'
  size?: 'sm' | 'md' | 'lg'
}

export function Button({ variant = 'soft', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-semibold transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' && 'rounded-lg px-3 py-2 text-[12.5px]',
        size === 'md' && 'rounded-xl px-4 py-3 text-[14px]',
        size === 'lg' && 'rounded-2xl px-4 py-3.5 text-[15px]',
        variant === 'primary' && 'bg-brand font-bold text-ink shadow-lg shadow-brand/20 hover:bg-brand-soft',
        variant === 'soft' && 'border border-line bg-surface-2/80 text-text hover:border-white/20',
        variant === 'ghost' && 'text-muted hover:bg-white/5 hover:text-text',
        variant === 'danger' && 'border border-danger/25 bg-danger/10 text-danger hover:bg-danger/20',
        variant === 'accent' &&
          'border border-brand/35 bg-brand/10 text-brand-soft hover:border-brand/55 hover:bg-brand/15',
        className,
      )}
    />
  )
}

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div aria-hidden="true" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-sheet relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 shadow-2xl sm:rounded-3xl"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-text">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1 -mt-1 shrink-0 rounded-full border border-line p-1.5 text-muted transition hover:text-text"
            aria-label="Cerrar"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function MoneyInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label?: string
  value: number
  onChange: (value: number) => void
  placeholder?: string
}) {
  return (
    <label className="block">
      {label ? <span className="label mb-1.5 block">{label}</span> : null}
      <div className="flex items-center gap-2 rounded-xl border border-line bg-ink/60 px-3.5 transition focus-within:border-brand/60 focus-within:ring-4 focus-within:ring-brand/10">
        <span className="text-lg font-semibold text-muted">$</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder ?? '0'}
          value={value > 0 ? formatInteger(value) : ''}
          onChange={(event) => {
            const digits = digitsOnly(event.target.value)
            onChange(digits ? Number(digits) : 0)
          }}
          className="num min-h-[48px] w-full bg-transparent py-2.5 text-[22px] font-semibold outline-none placeholder:text-muted/40"
        />
      </div>
    </label>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-xl border border-line bg-ink/60 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-lg px-2 py-2.5 text-[13px] font-semibold transition',
            value === option.value
              ? 'bg-surface-2 text-text shadow-sm ring-1 ring-white/5'
              : 'text-muted hover:text-text',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function MonthPicker({
  value,
  onChange,
  months = [],
  className,
}: {
  value: string
  onChange: (month: string) => void
  months?: string[]
  className?: string
}) {
  const options = useMemo(() => {
    const set = new Set<string>([currentMonthKey(), value, ...months])
    return [...set].filter(isValidMonthKey).sort((a, b) => b.localeCompare(a))
  }, [months, value])

  return (
    <div
      className={cn(
        'inline-flex items-center gap-0.5 rounded-xl border border-line bg-ink/60 p-1',
        className,
      )}
    >
      <button
        type="button"
        aria-label="Mes anterior"
        onClick={() => onChange(addMonths(value, -1))}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-text active:scale-95"
      >
        <ChevronLeft size={18} />
      </button>
      <label className="relative flex h-9 min-w-[118px] flex-1 cursor-pointer items-center justify-center rounded-lg px-2 text-[13px] font-semibold text-text transition hover:bg-white/5">
        <span className="pointer-events-none whitespace-nowrap">{formatMonthLabel(value)}</span>
        <select
          aria-label="Elegir mes"
          value={value}
          onChange={(event) => {
            if (event.target.value) onChange(event.target.value)
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        >
          {options.map((month) => (
            <option key={month} value={month}>
              {formatMonthLabel(month)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        aria-label="Mes siguiente"
        onClick={() => onChange(addMonths(value, 1))}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-text active:scale-95"
      >
        <ChevronRight size={18} />
      </button>
    </div>
  )
}

export function MonthSelect({
  value,
  onChange,
  months,
  className,
}: {
  value: string
  onChange: (value: string) => void
  months: string[]
  className?: string
}) {
  const options = useMemo(() => {
    const set = new Set<string>(months)
    if (value !== 'all') set.add(value)
    return [...set].filter(isValidMonthKey).sort((a, b) => b.localeCompare(a))
  }, [months, value])

  return (
    <div className={cn('relative', className)}>
      <select
        aria-label="Filtrar por mes"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field cursor-pointer appearance-none pr-9"
      >
        <option value="all">Todos los meses</option>
        {options.map((month) => (
          <option key={month} value={month}>
            {formatMonthLabel(month)}
          </option>
        ))}
      </select>
      <ChevronDown
        size={16}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
      />
    </div>
  )
}

export function StatCard({
  label,
  value,
  valueClass,
  emphasis,
}: {
  label: string
  value: string
  valueClass?: string
  emphasis?: boolean
}) {
  return (
    <div className={cn('rounded-2xl p-3', emphasis ? 'border border-brand/30 bg-brand/[0.08]' : 'card-soft')}>
      <p className="label">{label}</p>
      <p className={cn('num mt-1 text-[clamp(13px,3.7vw,15.5px)] font-semibold leading-tight', valueClass ?? 'text-text')}>
        {value}
      </p>
    </div>
  )
}

export function Empty({
  icon,
  title,
  description,
}: {
  icon?: ReactNode
  title: string
  description?: string
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      {icon ? (
        <div className="mb-1 grid h-11 w-11 place-items-center rounded-2xl bg-surface-2/70 text-muted">
          {icon}
        </div>
      ) : null}
      <p className="font-semibold text-text">{title}</p>
      {description ? (
        <p className="max-w-[280px] text-[13px] leading-relaxed text-muted">{description}</p>
      ) : null}
    </div>
  )
}

export function ConfirmDeleteButton({
  label = 'Eliminar',
  onConfirm,
  className,
  disabled,
}: {
  label?: string
  onConfirm: () => void | Promise<void>
  className?: string
  disabled?: boolean
}) {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 4000)
    return () => window.clearTimeout(timer)
  }, [armed])

  return (
    <Button
      variant="danger"
      className={cn('w-full', className)}
      disabled={disabled}
      onClick={() => {
        if (!armed) {
          setArmed(true)
          return
        }
        setArmed(false)
        void onConfirm()
      }}
    >
      <Trash2 size={16} />
      {armed ? 'Toca de nuevo para eliminar' : label}
    </Button>
  )
}
