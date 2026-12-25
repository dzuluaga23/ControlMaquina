import Dexie, { type Table } from 'dexie'
import { DB_NAME } from '../domain/constants'
import type { AppSettings, Expense, Withdrawal, Work } from '../domain/types'

export type SettingsRecord = {
  key: string
  value: AppSettings
}

class MiMaquinaDB extends Dexie {
  works!: Table<Work, string>
  expenses!: Table<Expense, string>
  withdrawals!: Table<Withdrawal, string>
  settings!: Table<SettingsRecord, string>

  constructor() {
    super(DB_NAME)
    this.version(1).stores({
      works: 'id, date, createdAt',
      expenses: 'id, date, createdAt',
      withdrawals: 'id, date, createdAt',
      settings: 'key',
    })
  }
}

export const db = new MiMaquinaDB()
