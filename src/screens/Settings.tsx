import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  BookOpen,
  ChevronLeft,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react'
import { useApp } from '../data/store'
import { DEFAULT_RATES } from '../domain/constants'
import { formatDateTime } from '../domain/format'
import type { BackupFile } from '../domain/types'
import {
  exportBackupFile,
  exportExcelFile,
  readBackupFile,
} from '../lib/files'
import { useToast } from '../components/toast'
import { Button, MoneyInput, Sheet } from '../components/ui'

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { data, updateSettings, restoreBackup, clearAllData, loadNotebookSeed } = useApp()
  const { settings, works, expenses, withdrawals } = data
  const { showToast } = useToast()

  const [machineName, setMachineName] = useState(settings.machineName)
  const [rate1, setRate1] = useState(settings.rates[0] ?? DEFAULT_RATES[0])
  const [rate2, setRate2] = useState(settings.rates[1] ?? DEFAULT_RATES[1])
  const [savingSettings, setSavingSettings] = useState(false)

  const [backupBusy, setBackupBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [pendingRestore, setPendingRestore] = useState<BackupFile | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [seedBusy, setSeedBusy] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  // Si se restaura un respaldo o cambian los ajustes, refrescamos los campos.
  useEffect(() => {
    setMachineName(settings.machineName)
    setRate1(settings.rates[0] ?? DEFAULT_RATES[0])
    setRate2(settings.rates[1] ?? DEFAULT_RATES[1])
  }, [settings.machineName, settings.rates])

  useEffect(() => {
    if (!confirmClear) return
    const timer = window.setTimeout(() => setConfirmClear(false), 5000)
    return () => window.clearTimeout(timer)
  }, [confirmClear])

  const trimmedName = machineName.trim()
  const canSave =
    trimmedName.length > 0 &&
    rate1 > 0 &&
    rate2 > 0 &&
    (trimmedName !== settings.machineName ||
      Math.round(rate1) !== settings.rates[0] ||
      Math.round(rate2) !== settings.rates[1])

  const handleSaveSettings = async () => {
    if (!trimmedName) {
      showToast('Escribe un nombre para la máquina', 'error')
      return
    }
    const first = Math.round(rate1)
    const second = Math.round(rate2)
    if (!(first > 0) || !(second > 0)) {
      showToast('Las dos tarifas deben ser mayores a $0', 'error')
      return
    }
    const oldRates = settings.rates
    const remap = (value: number): number =>
      value === oldRates[0] ? first : value === oldRates[1] ? second : value
    const clientRates = Object.fromEntries(
      Object.entries(settings.clientRates).map(([key, value]) => [key, remap(value)]),
    )

    setSavingSettings(true)
    try {
      await updateSettings({
        machineName: trimmedName.slice(0, 60),
        rates: [first, second],
        lastRate: remap(settings.lastRate),
        clientRates,
      })
      showToast('Cambios guardados')
    } catch (error) {
      console.error(error)
      showToast('No se pudieron guardar los cambios', 'error')
    } finally {
      setSavingSettings(false)
    }
  }

  const handleBackup = async () => {
    if (backupBusy) return
    setBackupBusy(true)
    try {
      const result = await exportBackupFile(data)
      if (result === 'cancelled') return
      await updateSettings({ lastBackupAt: Date.now() })
      showToast(result === 'shared' ? 'Respaldo listo' : 'Respaldo descargado')
    } catch (error) {
      console.error(error)
      showToast('No se pudo crear el respaldo', 'error')
    } finally {
      setBackupBusy(false)
    }
  }

  const handleExportAll = async () => {
    if (exportBusy) return
    setExportBusy(true)
    try {
      const result = await exportExcelFile(data, { kind: 'all' })
      if (result === 'cancelled') return
      showToast(result === 'shared' ? 'Excel listo para compartir' : 'Excel descargado')
    } catch (error) {
      console.error(error)
      showToast('No se pudo generar el Excel', 'error')
    } finally {
      setExportBusy(false)
    }
  }

  const handleRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setRestoreError(null)
    try {
      const backup = await readBackupFile(file)
      setPendingRestore(backup)
    } catch (error) {
      setRestoreError(error instanceof Error ? error.message : 'No se pudo leer el archivo.')
    }
  }

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return
    setRestoring(true)
    try {
      await restoreBackup(pendingRestore)
      setPendingRestore(null)
      showToast('Respaldo restaurado')
    } catch (error) {
      console.error(error)
      showToast('No se pudo restaurar el respaldo', 'error')
    } finally {
      setRestoring(false)
    }
  }

  const handleClear = async () => {
    setClearing(true)
    try {
      await clearAllData()
      setConfirmClear(false)
      showToast('Datos eliminados')
    } catch (error) {
      console.error(error)
      showToast('No se pudieron borrar los datos', 'error')
    } finally {
      setClearing(false)
    }
  }

  const handleLoadNotebook = async () => {
    if (seedBusy) return
    setSeedBusy(true)
    try {
      const added = await loadNotebookSeed()
      if (added.worksAdded || added.expensesAdded) {
        showToast(`Cuaderno agregado: ${added.worksAdded} trabajos y ${added.expensesAdded} gastos`)
      } else {
        showToast('Los registros del cuaderno ya estaban cargados')
      }
    } catch (error) {
      console.error(error)
      showToast('No se pudieron cargar los registros del cuaderno', 'error')
    } finally {
      setSeedBusy(false)
    }
  }

  const hasAnyData = works.length + expenses.length + withdrawals.length > 0
  const pendingTimestamp = pendingRestore ? Date.parse(pendingRestore.exportedAt) : NaN

  return (
    <div className="space-y-4 pt-1">
      <header className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Volver"
          onClick={onBack}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2/70 text-muted transition hover:border-brand/40 hover:text-brand active:scale-95"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0">
          <p className="label">Configuración</p>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight">Ajustes</h1>
        </div>
      </header>

      <section className="card space-y-3.5 p-4">
        <h2 className="text-[15px] font-semibold">Máquina y tarifas</h2>
        <label className="block">
          <span className="label mb-1.5 block">Nombre de la máquina</span>
          <input
            type="text"
            value={machineName}
            onChange={(event) => setMachineName(event.target.value)}
            maxLength={60}
            placeholder="Ej.: Retroexcavadora"
            autoComplete="off"
            className="field"
          />
        </label>
        <div className="space-y-3">
          <MoneyInput label="Tarifa 1 (por hora)" value={rate1} onChange={setRate1} />
          <MoneyInput label="Tarifa 2 (por hora)" value={rate2} onChange={setRate2} />
        </div>
        <p className="text-[11.5px] leading-relaxed text-muted">
          En cada trabajo eliges entre las dos tarifas. Si las cambias, los trabajos ya guardados
          conservan su valor.
        </p>
        <Button
          variant="primary"
          className="w-full"
          disabled={!canSave || savingSettings}
          onClick={() => void handleSaveSettings()}
        >
          {savingSettings ? <Loader2 size={16} className="animate-spin" /> : null}
          {savingSettings ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </section>

      <section className="card space-y-3 p-4">
        <div>
          <h2 className="text-[15px] font-semibold">Respaldos y Excel</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            {settings.lastBackupAt
              ? `Último respaldo: ${formatDateTime(settings.lastBackupAt)}`
              : 'Aún no has hecho ningún respaldo.'}
          </p>
        </div>

        <div className="space-y-2">
          <Button
            variant="primary"
            className="w-full"
            disabled={backupBusy}
            onClick={() => void handleBackup()}
          >
            {backupBusy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {backupBusy ? 'Creando respaldo…' : 'Respaldar datos'}
          </Button>
          <p className="text-[11.5px] leading-relaxed text-muted">
            Descarga un archivo con todo (trabajos, gastos, retiros y ajustes). Guárdalo en Google
            Drive, WhatsApp o tu correo. Con él recuperas todo si cambias de teléfono.
          </p>
        </div>

        <div className="space-y-2 border-t border-line/70 pt-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => void handleRestoreFile(event)}
          />
          <Button
            variant="soft"
            className="w-full"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
            Restaurar desde respaldo
          </Button>
          {restoreError ? (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-[12.5px] font-medium leading-snug text-danger"
            >
              {restoreError}
            </p>
          ) : null}
        </div>

        <div className="border-t border-line/70 pt-3">
          <Button
            variant="soft"
            className="w-full"
            disabled={exportBusy}
            onClick={() => void handleExportAll()}
          >
            {exportBusy ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <FileSpreadsheet size={16} />
            )}
            {exportBusy ? 'Generando Excel…' : 'Exportar todo a Excel'}
          </Button>
          <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
            El Excel es para revisar, imprimir o enviar. El respaldo JSON es el que sirve para
            recuperar la app.
          </p>
        </div>
      </section>

      <section className="card space-y-3 p-4">
        <div>
          <h2 className="text-[15px] font-semibold">Registros del cuaderno (Máquina 3)</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Se transcribieron 54 trabajos (05/10/2026 a 12/12/2026) y 18 gastos de las fotos del
            cuaderno. En un dispositivo nuevo se cargan solos la primera vez; si ya tienes datos,
            este botón agrega los que falten sin borrar ni duplicar los existentes.
          </p>
          <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
            Supuestos: tarifa de $130.000/h (la libreta solo anota horas), trabajos pendientes de
            cobro y fechas estimadas en los gastos que no tenían fecha. Todo se puede editar en la
            app.
          </p>
        </div>
        <Button
          variant="soft"
          className="w-full"
          disabled={seedBusy}
          onClick={() => void handleLoadNotebook()}
        >
          {seedBusy ? <Loader2 size={16} className="animate-spin" /> : <BookOpen size={16} />}
          {seedBusy ? 'Cargando…' : 'Cargar registros del cuaderno'}
        </Button>
      </section>

      <section className="card space-y-3 p-4">
        <div>
          <h2 className="text-[15px] font-semibold">Borrar datos</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Elimina de este dispositivo todos los trabajos, gastos y retiros. No se puede deshacer.
          </p>
        </div>
        {!hasAnyData ? (
          <p className="text-[12.5px] text-muted">No hay datos para borrar.</p>
        ) : confirmClear ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" disabled={clearing} onClick={() => setConfirmClear(false)}>
              Cancelar
            </Button>
            <Button variant="danger" disabled={clearing} onClick={() => void handleClear()}>
              {clearing ? 'Borrando…' : 'Sí, borrar todo'}
            </Button>
          </div>
        ) : (
          <Button variant="danger" className="w-full" onClick={() => setConfirmClear(true)}>
            <Trash2 size={16} />
            Borrar todos los datos
          </Button>
        )}
      </section>

      <section className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/40 p-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-info/10 text-info">
          <Info size={17} />
        </div>
        <div className="min-w-0">
          <h2 className="text-[13.5px] font-semibold">¿Dónde están mis datos?</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Se guardan solo en este dispositivo, no en la nube. La app funciona sin internet. Si
            cambias de teléfono, borras los datos del navegador o desinstalas la app, recupera todo
            con «Restaurar desde respaldo».
          </p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            Para instalarla: abre la página en Chrome o Safari, entra al menú del navegador y elige
            «Instalar app» o «Agregar a pantalla de inicio».
          </p>
        </div>
      </section>

      <Sheet
        open={pendingRestore !== null}
        onClose={() => {
          if (!restoring) setPendingRestore(null)
        }}
        title="Restaurar respaldo"
        subtitle="Se reemplazarán todos los datos de este dispositivo."
      >
        {pendingRestore ? (
          <div className="space-y-4">
            <div className="card-soft space-y-2 p-3.5 text-[13px]">
              <p className="flex items-center justify-between gap-3">
                <span className="text-muted">Respaldo del</span>
                <span className="font-medium">
                  {Number.isFinite(pendingTimestamp)
                    ? formatDateTime(pendingTimestamp)
                    : 'Fecha desconocida'}
                </span>
              </p>
              <p className="flex items-center justify-between gap-3">
                <span className="text-muted">Trabajos</span>
                <span className="num font-semibold">{pendingRestore.works.length}</span>
              </p>
              <p className="flex items-center justify-between gap-3">
                <span className="text-muted">Gastos</span>
                <span className="num font-semibold">{pendingRestore.expenses.length}</span>
              </p>
              <p className="flex items-center justify-between gap-3">
                <span className="text-muted">Retiros</span>
                <span className="num font-semibold">{pendingRestore.withdrawals.length}</span>
              </p>
            </div>
            <p className="rounded-xl border border-danger/25 bg-danger/10 px-3 py-2.5 text-[12.5px] leading-snug text-danger">
              Los datos actuales de este teléfono se borrarán y quedarán los del archivo.
            </p>
            <div className="space-y-2">
              <Button
                variant="primary"
                className="w-full"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
              >
                {restoring ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                {restoring ? 'Restaurando…' : 'Sí, restaurar respaldo'}
              </Button>
              <Button
                variant="ghost"
                className="w-full"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  )
}
