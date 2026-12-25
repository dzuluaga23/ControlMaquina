export const APP_ID = 'mi-maquina'
export const DB_NAME = 'mi-maquina-control-db'

export const DEFAULT_MACHINE_NAME = 'Mi máquina'
export const DEFAULT_RATES = [125000, 130000]

export const WORK_STATUS_LABELS = {
  pending: 'Pendiente',
  paid: 'Pagado',
} as const

export const EXPENSE_CATEGORIES = [
  'Combustible',
  'Operador',
  'Mantenimiento',
  'Repuestos',
  'Lavada',
  'Almacén',
  'Otros',
]

export const DEFAULT_EXPENSE_CATEGORY = 'Combustible'
