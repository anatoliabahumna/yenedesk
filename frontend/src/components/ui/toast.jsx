import { useCallback, useEffect, useRef, useState } from 'react'
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ToastContext } from './use-toast'

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const toastTimersRef = useRef(new Map())

  const removeToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id)
    if (timer) {
      window.clearTimeout(timer)
      toastTimersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  useEffect(() => {
    const activeToastIds = new Set(toasts.map((toast) => toast.id))

    toastTimersRef.current.forEach((timer, id) => {
      if (!activeToastIds.has(id)) {
        window.clearTimeout(timer)
        toastTimersRef.current.delete(id)
      }
    })

    toasts.forEach((toast) => {
      if (toast.duration <= 0 || toastTimersRef.current.has(toast.id)) return

      const timer = window.setTimeout(() => {
        removeToast(toast.id)
      }, toast.duration)
      toastTimersRef.current.set(toast.id, timer)
    })
  }, [removeToast, toasts])

  useEffect(() => () => {
    toastTimersRef.current.forEach((timer) => window.clearTimeout(timer))
    toastTimersRef.current.clear()
  }, [])

  const addToast = useCallback(({ title, description, type = 'info', duration = 4000 }) => {
    const id = Date.now() + Math.random()

    setToasts((prev) => {
      // Deduplicate: if a toast with the exact same title & description exists, don't add
      const isDuplicate = prev.some((t) => t.title === title && t.description === description)
      if (isDuplicate) return prev

      // Limit to 3 toasts max
      const next = [...prev, { id, title, description, type, duration }]
      return next.slice(-3)
    })

    return id
  }, [])

  const toast = useCallback((options) => {
    if (typeof options === 'string') {
      return addToast({ title: options, type: 'info' })
    }
    return addToast(options)
  }, [addToast])

  toast.success = useCallback((title, description) => {
    return addToast({ title, description, type: 'success' })
  }, [addToast])

  toast.error = useCallback((title, description) => {
    return addToast({ title, description, type: 'error' })
  }, [addToast])

  toast.warning = useCallback((title, description) => {
    return addToast({ title, description, type: 'warning' })
  }, [addToast])

  toast.info = useCallback((title, description) => {
    return addToast({ title, description, type: 'info' })
  }, [addToast])

  return (
    <ToastContext.Provider value={{ toast, removeToast }}>
      {children}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </ToastContext.Provider>
  )
}

function ToastContainer({ toasts, removeToast }) {
  const politeAnnouncement = toasts.filter((toast) => toast.type === 'success' || toast.type === 'info').map(toastAnnouncement).at(-1) || ''
  const assertiveAnnouncement = toasts.filter((toast) => toast.type === 'error' || toast.type === 'warning').map(toastAnnouncement).at(-1) || ''

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{politeAnnouncement}</div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">{assertiveAnnouncement}</div>
      <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
        ))}
      </div>
    </>
  )
}

function toastAnnouncement(toast) {
  return [toast.title, toast.description].filter(Boolean).join('. ')
}

function Toast({ toast, onClose }) {
  const icons = {
    success: <CheckCircle className="h-5 w-5 text-success" aria-hidden="true" />,
    error: <AlertCircle className="h-5 w-5 text-danger" aria-hidden="true" />,
    warning: <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />,
    info: <Info className="h-5 w-5 text-primary" aria-hidden="true" />,
  }

  const bgColors = {
    success: 'border-success/25 bg-success/10',
    error: 'border-danger/25 bg-danger/10',
    warning: 'border-warning/25 bg-warning/10',
    info: 'border-accent-subtle bg-accent-soft',
  }

  return (
    <div
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-[1.15rem] border p-4 shadow-lg backdrop-blur-sm',
        bgColors[toast.type]
      )}
    >
      <div className="flex-shrink-0 mt-0.5">
        {icons[toast.type]}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-foreground">
          {toast.title}
        </p>
        {toast.description && (
          <p className="mt-1 text-sm text-muted-foreground">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}
