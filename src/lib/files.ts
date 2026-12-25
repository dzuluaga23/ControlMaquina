import { makeBackup, validateBackup } from '../domain/calc'
import { buildExcelBlob, excelFileName, type ExportScope } from '../domain/excel'
import { slugify, todayISO } from '../domain/format'
import type { AppData, BackupFile } from '../domain/types'

export type SaveResult = 'shared' | 'downloaded' | 'cancelled'

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const media = window.matchMedia?.('(display-mode: standalone)').matches ?? false
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return media || iosStandalone
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/**
 * En la app instalada del celular abre el menú de compartir (Drive, WhatsApp, Archivos…).
 * En el navegador normal descarga el archivo. Si compartir falla, descarga.
 */
export async function saveFile(blob: Blob, filename: string, title: string): Promise<SaveResult> {
  if (isStandalone() && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title })
        return 'shared'
      }
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
    }
  }
  downloadBlob(blob, filename)
  return 'downloaded'
}

export async function exportBackupFile(data: AppData): Promise<SaveResult> {
  const backup = makeBackup(data)
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const slug = slugify(data.settings.machineName) || 'mi-maquina'
  return saveFile(blob, `Respaldo-${slug}-${todayISO()}.json`, 'Respaldo de Mi Máquina')
}

export async function exportExcelFile(data: AppData, scope: ExportScope): Promise<SaveResult> {
  const blob = await buildExcelBlob(data, scope)
  return saveFile(blob, excelFileName(data.settings.machineName, scope), 'Contabilidad')
}

export async function readBackupFile(file: File): Promise<BackupFile> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('El archivo es demasiado grande para ser un respaldo.')
  }
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new Error('El archivo no se pudo leer. Debe ser un respaldo en formato JSON.')
  }
  return validateBackup(raw)
}
