import { useMemo, useState } from 'react'

function cloneForm(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value)
  }

  return JSON.parse(JSON.stringify(value))
}

function formsMatch(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function useFormDialogState(createInitialForm, { onReset } = {}) {
  const getFreshForm = () => cloneForm(createInitialForm())

  const [isOpen, setIsOpen] = useState(false)
  const [showDiscardDialog, setShowDiscardDialog] = useState(false)
  const [form, setForm] = useState(() => getFreshForm())
  const [initialForm, setInitialForm] = useState(() => cloneForm(form))

  const hasUnsavedChanges = useMemo(
    () => !formsMatch(form, initialForm),
    [form, initialForm],
  )

  const replaceForm = (nextForm) => {
    const cloned = cloneForm(nextForm)
    setForm(cloned)
    setInitialForm(cloned)
  }

  const reset = () => {
    replaceForm(getFreshForm())
    onReset?.()
  }

  const closeImmediately = () => {
    setIsOpen(false)
    setShowDiscardDialog(false)
    reset()
  }

  const handleOpenChange = (nextOpen) => {
    if (nextOpen) {
      setIsOpen(true)
      return
    }

    if (hasUnsavedChanges) {
      setShowDiscardDialog(true)
      return
    }

    closeImmediately()
  }

  const openNew = () => {
    replaceForm(getFreshForm())
    setShowDiscardDialog(false)
    setIsOpen(true)
  }

  const openWithForm = (nextForm) => {
    replaceForm(nextForm)
    setShowDiscardDialog(false)
    setIsOpen(true)
  }

  return {
    closeImmediately,
    form,
    handleOpenChange,
    hasUnsavedChanges,
    isOpen,
    openNew,
    openWithForm,
    reset,
    setForm,
    setShowDiscardDialog,
    showDiscardDialog,
  }
}
