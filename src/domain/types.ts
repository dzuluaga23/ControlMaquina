export type Work = {
  id: string
  date: string // YYYY-MM-DD
  client: string
  odometerStart: number
  odometerEnd: number
  hours: number
  rate: number
  amount: number
  note?: string
  createdAt: number
  updatedAt: number
}

export type Expense = {
  id: string
  date: string
  category: string
  description: string
  amount: number
  createdAt: number
  updatedAt: number
}

export type Withdrawal = {
  id: string
  date: string
  person: string
  note?: string
  amount: number
  createdAt: number
  updatedAt: number
}

export type AppSettings = {
  machineName: string
  rates: number[]
  clientRates: Record<string, number>
  lastRate: number
  lastExpenseCategory: string
  lastBackupAt: number | null
}

export type AppData = {
  works: Work[]
  expenses: Expense[]
  withdrawals: Withdrawal[]
  settings: AppSettings
}

export type BackupFile = {
  app: 'mi-maquina'
  version: 1
  exportedAt: string
  works: Work[]
  expenses: Expense[]
  withdrawals: Withdrawal[]
  settings: AppSettings
}
