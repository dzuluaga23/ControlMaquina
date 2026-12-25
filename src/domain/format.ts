const MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
]

const MONTHS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

const integerFormatter = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

const pad2 = (value: number) => String(value).padStart(2, '0')

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Pesos colombianos sin decimales: "$ 1.586.000" (o "-$ 1.000" si es negativo). */
export function formatCOP(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0
  const sign = safe < 0 ? '-' : ''
  return `${sign}$ ${integerFormatter.format(Math.abs(safe))}`
}

/** Número entero con separadores de miles, para mostrar dentro de los campos de dinero. */
export function formatInteger(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
  return integerFormatter.format(safe)
}

/** Horas con al menos un decimal y máximo dos: 7,6 h · 8,0 h · 7,25 h */
export function formatHours(hours: number): string {
  const safe = Number.isFinite(hours) ? Math.max(0, round2(hours)) : 0
  let text = safe.toFixed(2)
  if (text.endsWith('0')) text = text.slice(0, -1)
  return `${text.replace('.', ',')} h`
}

/** Número decimal sin separador de miles y con coma: 110,1 */
export function formatDecimal(value: number): string {
  return String(round2(value)).replace('.', ',')
}

export function formatOdometer(value: number): string {
  return `${formatDecimal(value)} h`
}

/** Acepta "110,1", "110.1" o "110". Devuelve null si no es un número válido. */
export function parseDecimalInput(raw: string): number | null {
  const text = raw.trim().replace(/\s+/g, '').replace(',', '.')
  if (!text) return null
  if (!/^\d+(\.\d*)?$/.test(text) && !/^\.\d+$/.test(text)) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 12)
}

export function isValidDateISO(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1990 || year > 2200 || month < 1 || month > 12 || day < 1) return false
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function isValidMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function todayISO(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

export function currentMonthKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`
}

export function monthOf(dateISO: string): string {
  return dateISO.slice(0, 7)
}

export function addMonths(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1 + delta, 1)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

export function formatDateShort(dateISO: string): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  if (!year || !month || !day) return dateISO
  return `${day} ${MONTHS_SHORT[month - 1]} ${year}`
}

export function formatDateLong(dateISO: string): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  if (!year || !month || !day) return dateISO
  return `${day} de ${MONTHS_LONG[month - 1]} de ${year}`
}

/** "2026-12" → "Diciembre 2026" */
export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number)
  if (!year || !month) return monthKey
  const name = MONTHS_LONG[month - 1] ?? ''
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}
