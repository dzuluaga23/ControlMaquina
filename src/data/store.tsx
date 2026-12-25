import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  DEFAULT_EXPENSE_CATEGORY,
  DEFAULT_MACHINE_NAME,
  DEFAULT_RATES,
} from '../domain/constants'
import { clientKey, defaultSettings, mergeSettings, normalizeWorkStatus } from '../domain/calc'
import type { AppData, AppSettings, BackupFile, Expense, Withdrawal, Work, WorkStatus } from '../domain/types'
import { db } from './db'
import { NOTEBOOK_SEED_MARKER, buildNotebookSeed } from './notebookSeed'

const SETTINGS_KEY = 'app'

function emptyData(): AppData {
  return { works: [], expenses: [], withdrawals: [], settings: defaultSettings() }
}

function hasSeedMarker(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(NOTEBOOK_SEED_MARKER) === '1'
  } catch {
    return false
  }
}

function markSeedApplied(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(NOTEBOOK_SEED_MARKER, '1')
  } catch {
    // Si el navegador no permite localStorage, la marca es solo una ayuda contra resembrados.
  }
}

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item]
}

type AppContextValue = {
  ready: boolean
  loadError: string | null
  data: AppData
  saveWork: (work: Work) => Promise<void>
  setWorkStatus: (id: string, status: WorkStatus) => Promise<void>
  deleteWork: (id: string) => Promise<void>
  saveExpense: (expense: Expense) => Promise<void>
  deleteExpense: (id: string) => Promise<void>
  saveWithdrawal: (withdrawal: Withdrawal) => Promise<void>
  deleteWithdrawal: (id: string) => Promise<void>
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>
  restoreBackup: (backup: BackupFile) => Promise<void>
  clearAllData: () => Promise<void>
  loadNotebookSeed: () => Promise<{ worksAdded: number; expensesAdded: number }>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(emptyData)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const dataRef = useRef(data)

  const apply = useCallback((next: AppData) => {
    dataRef.current = next
    setData(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [works, expenses, withdrawals, settingsRecord] = await Promise.all([
          db.works.toArray(),
          db.expenses.toArray(),
          db.withdrawals.toArray(),
          db.settings.get(SETTINGS_KEY),
        ])
        if (cancelled) return
        const dbIsEmpty =
          works.length === 0 &&
          expenses.length === 0 &&
          withdrawals.length === 0 &&
          settingsRecord === undefined
        if (dbIsEmpty && !hasSeedMarker()) {
          try {
            const seed = buildNotebookSeed()
            await db.transaction('rw', db.works, db.expenses, db.settings, async () => {
              await db.works.bulkPut(seed.works)
              await db.expenses.bulkPut(seed.expenses)
              await db.settings.put({ key: SETTINGS_KEY, value: seed.settings })
            })
            markSeedApplied()
            if (!cancelled) {
              apply({
                works: seed.works,
                expenses: seed.expenses,
                withdrawals: [],
                settings: seed.settings,
              })
            }
            return
          } catch (seedError) {
            // Si falla la carga inicial del cuaderno, la app sigue disponible vacía.
            console.error(seedError)
          }
        }
        if (cancelled) return
        apply({
          works: works.map(normalizeWorkStatus),
          expenses,
          withdrawals,
          settings: mergeSettings(settingsRecord?.value),
        })
      } catch (error) {
        console.error(error)
        if (!cancelled) {
          setLoadError(
            'No se pudo abrir el almacenamiento de este dispositivo. Revisa que no estés en una ventana privada e inténtalo de nuevo.',
          )
        }
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [apply])

  // Pide al navegador que no borre los datos por falta de espacio.
  useEffect(() => {
    if (!ready || loadError) return
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => undefined)
    }
  }, [ready, loadError])

  const saveWork = useCallback(
    async (work: Work) => {
      const before = dataRef.current
      const nextSettings: AppSettings = {
        ...before.settings,
        lastRate: work.rate,
        clientRates: { ...before.settings.clientRates, [clientKey(work.client)]: work.rate },
      }
      await db.transaction('rw', db.works, db.settings, async () => {
        await db.works.put(work)
        await db.settings.put({ key: SETTINGS_KEY, value: nextSettings })
      })
      const latest = dataRef.current
      apply({
        ...latest,
        works: upsert(latest.works, work),
        settings: { ...latest.settings, ...nextSettings },
      })
    },
    [apply],
  )

  const setWorkStatus = useCallback(
    async (id: string, status: WorkStatus) => {
      const latest = dataRef.current
      const existing = latest.works.find((work) => work.id === id)
      if (!existing) return
      if (existing.status === status) return
      const updated: Work = { ...existing, status, updatedAt: Date.now() }
      await db.works.put(updated)
      const current = dataRef.current
      apply({
        ...current,
        works: current.works.map((work) => (work.id === id ? updated : work)),
      })
    },
    [apply],
  )

  const deleteWork = useCallback(
    async (id: string) => {
      await db.works.delete(id)
      const latest = dataRef.current
      apply({ ...latest, works: latest.works.filter((work) => work.id !== id) })
    },
    [apply],
  )

  const saveExpense = useCallback(
    async (expense: Expense) => {
      const before = dataRef.current
      const nextSettings: AppSettings = {
        ...before.settings,
        lastExpenseCategory: expense.category,
      }
      await db.transaction('rw', db.expenses, db.settings, async () => {
        await db.expenses.put(expense)
        await db.settings.put({ key: SETTINGS_KEY, value: nextSettings })
      })
      const latest = dataRef.current
      apply({
        ...latest,
        expenses: upsert(latest.expenses, expense),
        settings: { ...latest.settings, lastExpenseCategory: expense.category },
      })
    },
    [apply],
  )

  const deleteExpense = useCallback(
    async (id: string) => {
      await db.expenses.delete(id)
      const latest = dataRef.current
      apply({ ...latest, expenses: latest.expenses.filter((expense) => expense.id !== id) })
    },
    [apply],
  )

  const saveWithdrawal = useCallback(
    async (withdrawal: Withdrawal) => {
      await db.withdrawals.put(withdrawal)
      const latest = dataRef.current
      apply({ ...latest, withdrawals: upsert(latest.withdrawals, withdrawal) })
    },
    [apply],
  )

  const deleteWithdrawal = useCallback(
    async (id: string) => {
      await db.withdrawals.delete(id)
      const latest = dataRef.current
      apply({ ...latest, withdrawals: latest.withdrawals.filter((withdrawal) => withdrawal.id !== id) })
    },
    [apply],
  )

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const latest = dataRef.current
      const next: AppSettings = { ...latest.settings, ...patch }
      await db.settings.put({ key: SETTINGS_KEY, value: next })
      apply({ ...dataRef.current, settings: next })
    },
    [apply],
  )

  const restoreBackup = useCallback(
    async (backup: BackupFile) => {
      const settings: AppSettings = { ...mergeSettings(backup.settings), lastBackupAt: Date.now() }
      await db.transaction('rw', db.works, db.expenses, db.withdrawals, db.settings, async () => {
        await db.works.clear()
        await db.expenses.clear()
        await db.withdrawals.clear()
        if (backup.works.length) await db.works.bulkPut(backup.works)
        if (backup.expenses.length) await db.expenses.bulkPut(backup.expenses)
        if (backup.withdrawals.length) await db.withdrawals.bulkPut(backup.withdrawals)
        await db.settings.put({ key: SETTINGS_KEY, value: settings })
      })
      markSeedApplied()
      apply({
        works: backup.works.map(normalizeWorkStatus),
        expenses: backup.expenses,
        withdrawals: backup.withdrawals,
        settings,
      })
    },
    [apply],
  )

  const clearAllData = useCallback(async () => {
    const latest = dataRef.current
    const nextSettings: AppSettings = {
      ...latest.settings,
      clientRates: {},
      clientDocs: {},
      lastRate: latest.settings.rates[1] ?? latest.settings.rates[0] ?? DEFAULT_RATES[1],
      lastExpenseCategory: DEFAULT_EXPENSE_CATEGORY,
    }
    await db.transaction('rw', db.works, db.expenses, db.withdrawals, db.settings, async () => {
      await db.works.clear()
      await db.expenses.clear()
      await db.withdrawals.clear()
      await db.settings.put({ key: SETTINGS_KEY, value: nextSettings })
    })
    markSeedApplied()
    apply({ works: [], expenses: [], withdrawals: [], settings: nextSettings })
  }, [apply])

  const loadNotebookSeed = useCallback(
    async () => {
      const seed = buildNotebookSeed()
      const current = dataRef.current
      const workIds = new Set(current.works.map((work) => work.id))
      const expenseIds = new Set(current.expenses.map((expense) => expense.id))
      const newWorks = seed.works.filter((work) => !workIds.has(work.id))
      const newExpenses = seed.expenses.filter((expense) => !expenseIds.has(expense.id))

      if (newWorks.length === 0 && newExpenses.length === 0) {
        markSeedApplied()
        return { worksAdded: 0, expensesAdded: 0 }
      }

      const settings: AppSettings = {
        ...current.settings,
        machineName:
          !current.settings.machineName.trim() || current.settings.machineName === DEFAULT_MACHINE_NAME
            ? seed.settings.machineName
            : current.settings.machineName,
        clientRates: { ...seed.settings.clientRates, ...current.settings.clientRates },
      }
      await db.transaction('rw', db.works, db.expenses, db.settings, async () => {
        if (newWorks.length) await db.works.bulkPut(newWorks)
        if (newExpenses.length) await db.expenses.bulkPut(newExpenses)
        await db.settings.put({ key: SETTINGS_KEY, value: settings })
      })
      markSeedApplied()
      const latest = dataRef.current
      apply({
        ...latest,
        works: [...latest.works, ...newWorks],
        expenses: [...latest.expenses, ...newExpenses],
        settings,
      })
      return { worksAdded: newWorks.length, expensesAdded: newExpenses.length }
    },
    [apply],
  )

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      loadError,
      data,
      saveWork,
      setWorkStatus,
      deleteWork,
      saveExpense,
      deleteExpense,
      saveWithdrawal,
      deleteWithdrawal,
      updateSettings,
      restoreBackup,
      clearAllData,
      loadNotebookSeed,
    }),
    [
      ready,
      loadError,
      data,
      saveWork,
      setWorkStatus,
      deleteWork,
      saveExpense,
      deleteExpense,
      saveWithdrawal,
      deleteWithdrawal,
      updateSettings,
      restoreBackup,
      clearAllData,
      loadNotebookSeed,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp debe usarse dentro de AppProvider')
  return context
}
