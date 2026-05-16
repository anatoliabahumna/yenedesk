import { useState, useCallback } from 'react'
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ToastContext } from './use-toast'

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const addToast = useCallback(({ title, description, type = 'info', duration = 4000 }) => {
    const id = Date.now() + Math.random()
    setToasts((prev) => {
      // Deduplicate: if a toast with the exact same title & description exists, don't add
      const isDuplicate = prev.some((t) => t.title === title && t.description === description)
      if (isDuplicate) return prev
      
      // Limit to 3 toasts max
      const next = [...prev, { id, title, description, type }]
      if (next.length > 3) return next.slice(next.length - 3)
      return next
    })

    if (duration > 0) {
      setTimeout(() => {
        removeToast(id)
      }, duration)
    }

    return id
  }, [removeToast])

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
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-full max-w-sm flex-col gap-2" role="status" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
      ))}
    </div>
  )
}

function Toast({ toast, onClose }) {
  const icons = {
    success: <CheckCircle className="h-5 w-5 text-success" />,
    error: <AlertCircle className="h-5 w-5 text-danger" />,
    warning: <AlertTriangle className="h-5 w-5 text-warning" />,
    info: <Info className="h-5 w-5 text-primary" />
  }

  const bgColors = {
    success: 'border-success/25 bg-success/10',
    error: 'border-danger/25 bg-danger/10',
    warning: 'border-warning/25 bg-warning/10',
    info: 'border-accent-subtle bg-accent-soft'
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
        onClick={onClose}
        className="flex-shrink-0 text-muted-foreground transition-colors hover:text-foreground"
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
