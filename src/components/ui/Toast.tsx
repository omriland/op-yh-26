import { Alert, CloseButton } from '@heroui/react'
import { RotateCcw } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  alertStatusForToastTone,
  formatToastMessage,
  isStickyToastTone,
  type ToastTone,
} from '../../lib/toastAlert'

type ToastItem = {
  id: number
  message: string
  tone: ToastTone
  /** An undo toast stays until its owner dismisses it; it never times out on its own. */
  undo?: { label: string; onUndo: () => void }
  closing?: boolean
}

export type UndoToastOptions = {
  message: string
  onUndo: () => void
  undoLabel?: string
}

type ToastApi = {
  show: (message: string, tone?: ToastTone) => void
  /** A toast with an undo button. The caller removes it with the returned `dismiss`. */
  showUndo: (options: UndoToastOptions) => { dismiss: () => void }
}

const ToastContext = createContext<ToastApi | null>(null)

/** Exit opacity duration — matches `--duration-base` (180ms). */
const TOAST_EXIT_MS = 180

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const show = useCallback((message: string, tone: ToastTone = 'done') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setItems((prev) => [...prev, { id, message: formatToastMessage(message), tone }])
  }, [])

  const showUndo = useCallback(
    ({ message, onUndo, undoLabel = 'ביטול הפעולה' }: UndoToastOptions) => {
      const id = Date.now() + Math.floor(Math.random() * 1000)
      setItems((prev) => [
        ...prev,
        { id, message: formatToastMessage(message), tone: 'info', undo: { label: undoLabel, onUndo } },
      ])
      return {
        dismiss: () =>
          setItems((prev) => prev.map((item) => (item.id === id ? { ...item, closing: true } : item))),
      }
    },
    [],
  )

  const value = useMemo(() => ({ show, showUndo }), [show, showUndo])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="toast-stack light"
        dir="rtl"
        lang="he"
        data-theme="light"
        data-vibrant-palette="true"
        aria-live="polite"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [leaving, setLeaving] = useState(false)

  const beginDismiss = useCallback(() => {
    setLeaving(true)
  }, [])

  const keepsItself = Boolean(item.undo)

  useEffect(() => {
    if (keepsItself) return
    const ms = isStickyToastTone(item.tone) ? 6000 : 4000
    const timer = window.setTimeout(beginDismiss, ms)
    return () => window.clearTimeout(timer)
  }, [item.tone, keepsItself, beginDismiss])

  useEffect(() => {
    if (item.closing) beginDismiss()
  }, [item.closing, beginDismiss])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => onDismiss(item.id), TOAST_EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, item.id, onDismiss])

  const sticky = isStickyToastTone(item.tone)

  return (
    <div
      className={['toast', leaving ? 'toast--leaving' : ''].filter(Boolean).join(' ')}
      dir="rtl"
    >
      <Alert dir="rtl" status={alertStatusForToastTone(item.tone)} role={sticky ? 'alert' : 'status'}>
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{item.message}</Alert.Title>
        </Alert.Content>
        {item.undo ? (
          <button type="button" className="toast__undo" onClick={item.undo.onUndo}>
            <RotateCcw size={18} strokeWidth={1.75} aria-hidden="true" className="icon-mirror" />
            {item.undo.label}
          </button>
        ) : null}
        {sticky ? <CloseButton aria-label="סגירה" onPress={beginDismiss} /> : null}
      </Alert>
    </div>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
