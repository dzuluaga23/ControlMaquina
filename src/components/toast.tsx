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
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn'

type ToastTone = 'success' | 'error'

type ToastState = {
  id: number
  message: string
  tone: ToastTone
}

type ToastContextValue = {
  showToast: (message: string, tone?: ToastTone) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timerRef = useRef<number | null>(null)

  const showToast = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ id: Date.now(), message, tone })
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast
        ? createPortal(
            <div
              className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center px-4"
              style={{ paddingTop: 'max(env(safe-area-inset-top), 0px)' }}
            >
              <div
                key={toast.id}
                role="status"
                aria-live="polite"
                className={cn(
                  'animate-toast mt-3 flex max-w-sm items-center gap-2 rounded-2xl border px-4 py-2.5 text-[13px] font-semibold shadow-2xl shadow-black/40 backdrop-blur-xl',
                  toast.tone === 'error'
                    ? 'border-danger/35 bg-[#2a1218]/95 text-danger'
                    : 'border-brand/30 bg-[#1c1708]/95 text-brand-soft',
                )}
              >
                {toast.message}
              </div>
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast debe usarse dentro de ToastProvider')
  return context
}
