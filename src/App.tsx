import { useEffect, useState } from 'react'
import { BarChart3, ClipboardList, Home as HomeIcon, Loader2, Receipt, Users } from 'lucide-react'
import { AppProvider, useApp } from './data/store'
import type { Expense, Withdrawal, Work } from './domain/types'
import { cn } from './lib/cn'
import { ToastProvider } from './components/toast'
import { WorkSheet } from './components/WorkSheet'
import { ExpenseSheet } from './components/ExpenseSheet'
import { WithdrawalSheet } from './components/WithdrawalSheet'
import { InvoiceSheet } from './components/InvoiceSheet'
import { Home } from './screens/Home'
import { WorksScreen } from './screens/Works'
import { ExpensesScreen } from './screens/Expenses'
import { ClientsScreen } from './screens/Clients'
import { ReportsScreen } from './screens/Reports'
import { SettingsScreen } from './screens/Settings'

type Tab = 'home' | 'works' | 'expenses' | 'clients' | 'reports'

const NAV: Array<{ id: Tab; label: string; icon: typeof HomeIcon }> = [
  { id: 'home', label: 'Inicio', icon: HomeIcon },
  { id: 'works', label: 'Trabajos', icon: ClipboardList },
  { id: 'expenses', label: 'Gastos', icon: Receipt },
  { id: 'clients', label: 'Clientes', icon: Users },
  { id: 'reports', label: 'Reportes', icon: BarChart3 },
]

type SheetState =
  | { type: 'work'; work: Work | null; key: number }
  | { type: 'expense'; expense: Expense | null; key: number }
  | { type: 'withdrawal'; withdrawal: Withdrawal | null; key: number }
  | { type: 'invoice'; clientName: string; key: number }

function Shell() {
  const { ready, loadError } = useApp()
  const [tab, setTab] = useState<Tab>('home')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [worksFilter, setWorksFilter] = useState<string | null>(null)
  const [sheet, setSheet] = useState<SheetState | null>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [tab, settingsOpen])

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-muted">
        <Loader2 className="animate-spin" size={26} />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-6 text-center">
        <div className="max-w-sm">
          <p className="text-[15px] font-semibold text-text">No se pudieron cargar los datos</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{loadError}</p>
        </div>
      </div>
    )
  }

  const openWork = (work: Work | null) => setSheet({ type: 'work', work, key: Date.now() })
  const openExpense = (expense: Expense | null) =>
    setSheet({ type: 'expense', expense, key: Date.now() })
  const openWithdrawal = (withdrawal: Withdrawal | null) =>
    setSheet({ type: 'withdrawal', withdrawal, key: Date.now() })
  const openInvoice = (clientName: string) =>
    setSheet({ type: 'invoice', clientName, key: Date.now() })

  const navigate = (next: Tab) => {
    if (next === 'works') setWorksFilter(null)
    setSettingsOpen(false)
    setTab(next)
  }

  const openClient = (name: string) => {
    setWorksFilter(name)
    setSettingsOpen(false)
    setTab('works')
  }

  const viewAllWorks = () => {
    setWorksFilter(null)
    setSettingsOpen(false)
    setTab('works')
  }

  const screenKey = settingsOpen ? 'settings' : tab

  return (
    <>
      <div className="safe-top mx-auto min-h-dvh w-full max-w-md px-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <div key={screenKey} className="animate-fade-up">
          {settingsOpen ? (
            <SettingsScreen onBack={() => setSettingsOpen(false)} />
          ) : tab === 'home' ? (
            <Home
              onNewWork={() => openWork(null)}
              onNewExpense={() => openExpense(null)}
              onOpenSettings={() => setSettingsOpen(true)}
              onSeeAllWorks={viewAllWorks}
              onEditWork={(work) => openWork(work)}
            />
          ) : tab === 'works' ? (
            <WorksScreen
              clientFilter={worksFilter}
              onClientFilterChange={setWorksFilter}
              onNewWork={() => openWork(null)}
              onEditWork={(work) => openWork(work)}
            />
          ) : tab === 'expenses' ? (
            <ExpensesScreen
              onNewExpense={() => openExpense(null)}
              onEditExpense={(expense) => openExpense(expense)}
              onNewWithdrawal={() => openWithdrawal(null)}
              onEditWithdrawal={(withdrawal) => openWithdrawal(withdrawal)}
            />
          ) : tab === 'clients' ? (
            <ClientsScreen onSelectClient={openClient} onNewInvoice={openInvoice} />
          ) : (
            <ReportsScreen />
          )}
        </div>
      </div>

      {!settingsOpen ? (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-ink/90 backdrop-blur-xl sm:inset-x-auto sm:bottom-5 sm:left-1/2 sm:w-[26rem] sm:-translate-x-1/2 sm:rounded-2xl sm:border sm:border-line sm:shadow-2xl">
          <div
            className="mx-auto flex max-w-md items-stretch justify-around px-1.5"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            {NAV.map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigate(item.id)}
                  className={cn(
                    'flex flex-1 flex-col items-center gap-1 px-1 py-2.5 text-[10px] font-semibold transition',
                    active ? 'text-brand' : 'text-muted hover:text-text',
                  )}
                >
                  <Icon size={20} strokeWidth={active ? 2.4 : 2} />
                  {item.label}
                </button>
              )
            })}
          </div>
        </nav>
      ) : null}

      {sheet?.type === 'work' ? (
        <WorkSheet key={`w-${sheet.key}`} work={sheet.work} onClose={() => setSheet(null)} />
      ) : null}
      {sheet?.type === 'expense' ? (
        <ExpenseSheet
          key={`e-${sheet.key}`}
          expense={sheet.expense}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.type === 'withdrawal' ? (
        <WithdrawalSheet
          key={`r-${sheet.key}`}
          withdrawal={sheet.withdrawal}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.type === 'invoice' ? (
        <InvoiceSheet
          key={`i-${sheet.key}`}
          clientName={sheet.clientName}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <Shell />
      </AppProvider>
    </ToastProvider>
  )
}
