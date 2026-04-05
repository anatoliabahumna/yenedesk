import { useEffect, useState } from 'react'
import { Plus, Settings, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { PartList } from './components/PartList'
import { OrderList } from './components/OrderList'
import { BuildStatus } from './components/BuildStatus'
import { BuildDialog } from './components/BuildDialog'
import { PartDialog } from './components/PartDialog'
import { OrderDialog } from './components/OrderDialog'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { DiscardChangesDialog } from '@/components/app/DiscardChangesDialog'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { usePCBuilderData } from '@/hooks/usePCBuilderData'
import { useFormDialogState } from '@/hooks/useFormDialogState'
import { getLocalDateString } from '@/lib/dates'

const TABS = [
  { id: 'plan', label: 'Plan' },
  { id: 'procurement', label: 'Procurement' },
  { id: 'status', label: 'Build Status' },
]

const ORDER_STATUS_SEQUENCE = ['ordered', 'shipped', 'delivered', 'returned', 'cancelled']

function createBuildForm() {
  return { name: '', note: '' }
}

function createPartForm() {
  return { category: '', part_name: '', store: '', price: '', url: '', note: '' }
}

function createOrderForm() {
  return {
    item: '',
    date: getLocalDateString(),
    store: '',
    price: '',
    status: 'ordered',
    courier: '',
    tracking_number: '',
    note: '',
  }
}

function formatImportSummary({ importedCount, invalidRows, failedRows }) {
  const issues = [...invalidRows, ...failedRows]
  const details = issues.slice(0, 2).map((issue) => `Row ${issue.row}: ${issue.message}`)
  const remainder = issues.length > 2 ? `+${issues.length - 2} more.` : ''
  const counts = `${importedCount} imported, ${invalidRows.length} invalid, ${failedRows.length} failed.`

  return [counts, ...details, remainder].filter(Boolean).join(' ')
}

export default function PCBuilder() {
  const { toast } = useToast()
  const {
    builds, currentBuildId, setCurrentBuildId, parts, orders, isLoading,
    saveBuild, deleteBuild, savePart, quickAddPart, importParts, saveOrder, updateOrderStatus, deleteItem,
  } = usePCBuilderData(toast)

  const [activeTab, setActiveTab] = useState('plan')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [budget, setBudget] = useState('')
  const [buildDialogMode, setBuildDialogMode] = useState('new')
  const [buildToDelete, setBuildToDelete] = useState(null)
  const [currentPart, setCurrentPart] = useState(null)
  const [currentOrder, setCurrentOrder] = useState(null)
  const [isBuildDeleteDialogOpen, setIsBuildDeleteDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [deleteType, setDeleteType] = useState(null)

  const buildDialog = useFormDialogState(createBuildForm, {
    onReset: () => {
      setBuildDialogMode('new')
    },
  })

  const partDialog = useFormDialogState(createPartForm, {
    onReset: () => {
      setCurrentPart(null)
    },
  })

  const orderDialog = useFormDialogState(createOrderForm, {
    onReset: () => {
      setCurrentOrder(null)
    },
  })

  useEffect(() => {
    if (!currentBuildId) {
      setBudget('')
      return
    }

    setBudget(window.localStorage.getItem(`pcBudget_${currentBuildId}`) || '')
  }, [currentBuildId])

  const handleBuildSubmit = async (event) => {
    event.preventDefault()
    if (!buildDialog.form.name.trim()) return toast.warning('Build name is required')

    try {
      setIsSubmitting(true)
      await saveBuild(buildDialog.form, buildDialogMode)
      buildDialog.closeImmediately()
      toast.success(buildDialogMode === 'new' ? 'Build created' : 'Build updated')
    } catch (error) {
      toast.error('Failed to save build', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleBuildDelete = async () => {
    try {
      setIsSubmitting(true)
      await deleteBuild(buildToDelete)
      setIsBuildDeleteDialogOpen(false)
      toast.success('Build deleted')
    } catch (error) {
      toast.error('Failed to delete build', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePartSubmit = async (event) => {
    event.preventDefault()
    if (!partDialog.form.category || !partDialog.form.part_name) return toast.warning('Category and part name are required')

    try {
      setIsSubmitting(true)
      await savePart(partDialog.form, currentPart)
      partDialog.closeImmediately()
      toast.success(currentPart ? 'Part updated' : 'Part added')
    } catch (error) {
      toast.error('Failed to save part', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleQuickAdd = async (partData) => {
    try {
      await quickAddPart(partData)
      toast.success('Part added')
    } catch (error) {
      toast.error('Failed to add part', error.message)
    }
  }

  const handleExport = () => {
    const data = { version: 1, exportedAt: new Date().toISOString(), parts }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `pc-build-export-${getLocalDateString()}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success('Parts exported')
  }

  const handleImport = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      const json = JSON.parse(text)
      const importedParts = Array.isArray(json.parts) ? json.parts : null

      if (!importedParts) {
        throw new Error('Import file must contain a parts array.')
      }

      const result = await importParts(importedParts)
      const summary = formatImportSummary(result)

      if (result.invalidRows.length || result.failedRows.length) {
        if (result.importedCount > 0) {
          toast.warning('Import completed with issues', summary)
        } else {
          toast.error('Import failed', summary)
        }
      } else {
        toast.success('Import completed')
      }
    } catch (error) {
      toast.error('Import failed', error.message)
    } finally {
      event.target.value = ''
    }
  }

  const handleBudgetChange = (value) => {
    setBudget(value)
    if (currentBuildId) {
      window.localStorage.setItem(`pcBudget_${currentBuildId}`, value)
    }
  }

  const handleOrderSubmit = async (event) => {
    event.preventDefault()
    if (!orderDialog.form.item || !orderDialog.form.date || !orderDialog.form.store) return toast.warning('Item, date, and store are required')

    try {
      setIsSubmitting(true)
      await saveOrder(orderDialog.form, currentOrder)
      orderDialog.closeImmediately()
      toast.success(currentOrder ? 'Order updated' : 'Order added')
    } catch (error) {
      toast.error('Failed to save order', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleStatusChange = async (order) => {
    const currentIndex = Math.max(0, ORDER_STATUS_SEQUENCE.indexOf(order.status))
    const nextStatus = ORDER_STATUS_SEQUENCE[(currentIndex + 1) % ORDER_STATUS_SEQUENCE.length]

    try {
      await updateOrderStatus(order, nextStatus)
    } catch (error) {
      toast.error('Failed to update order status', error.message)
    }
  }

  const handleDelete = async () => {
    try {
      setIsSubmitting(true)
      await deleteItem(itemToDelete, deleteType)
      toast.success('Item deleted')
      setIsDeleteDialogOpen(false)
      setItemToDelete(null)
    } catch (error) {
      toast.error('Failed to delete item', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoading && !builds.length) {
    return (
      <div className="space-y-6">
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/50" />
        <div className="h-10 w-72 animate-pulse rounded-md bg-muted/50" />
        <div className="surface-panel overflow-hidden">
          <div className="h-12 w-full border-b border-border/50 bg-muted/20" />
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-14 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-20 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-32 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-20 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="PC Builder"
        description="Plan components, log purchases, and track build readiness from the same workspace."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={currentBuildId || ''}
              onChange={(event) => setCurrentBuildId(Number(event.target.value))}
              name="current_build"
              className="min-w-[220px]"
            >
              {builds.map((build) => (
                <option key={build.id} value={build.id}>
                  {build.name}
                </option>
              ))}
            </Select>
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                setBuildDialogMode('new')
                buildDialog.openNew()
              }}
              aria-label="Create build"
            >
              <Plus className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                const build = builds.find((item) => item.id === currentBuildId)
                if (!build) return
                setBuildDialogMode('rename')
                buildDialog.openWithForm({ name: build.name, note: build.note || '' })
              }}
              aria-label="Edit current build"
            >
              <Settings className="h-4 w-4" />
            </Button>
            <Button
              variant="destructive"
              size="icon"
              onClick={() => {
                const build = builds.find((item) => item.id === currentBuildId)
                if (!build) return
                setBuildToDelete(build)
                setIsBuildDeleteDialogOpen(true)
              }}
              aria-label="Delete current build"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        }
      />

      <SegmentedControl items={TABS} value={activeTab} onChange={setActiveTab} />

      {activeTab === 'plan' ? (
        <PartList
          parts={parts}
          budget={budget}
          onBudgetChange={handleBudgetChange}
          onAdd={() => {
            setCurrentPart(null)
            partDialog.openNew()
          }}
          onEdit={(part) => {
            setCurrentPart(part)
            partDialog.openWithForm({ ...part, price: part.price || '' })
          }}
          onDelete={(part) => {
            setItemToDelete(part)
            setDeleteType('part')
            setIsDeleteDialogOpen(true)
          }}
          onQuickAdd={handleQuickAdd}
          onExport={handleExport}
          onImport={handleImport}
        />
      ) : null}

      {activeTab === 'procurement' ? (
        <OrderList
          orders={orders}
          onAdd={() => {
            setCurrentOrder(null)
            orderDialog.openNew()
          }}
          onEdit={(order) => {
            setCurrentOrder(order)
            orderDialog.openWithForm({ ...order, price: order.price || '' })
          }}
          onDelete={(order) => {
            setItemToDelete(order)
            setDeleteType('order')
            setIsDeleteDialogOpen(true)
          }}
          onStatusChange={handleStatusChange}
        />
      ) : null}

      {activeTab === 'status' ? (
        <BuildStatus parts={parts} orders={orders} />
      ) : null}

      <BuildDialog
        isOpen={buildDialog.isOpen}
        onOpenChange={buildDialog.handleOpenChange}
        mode={buildDialogMode}
        form={buildDialog.form}
        setForm={buildDialog.setForm}
        isSubmitting={isSubmitting}
        onSubmit={handleBuildSubmit}
      />

      <PartDialog
        isOpen={partDialog.isOpen}
        onOpenChange={partDialog.handleOpenChange}
        currentPart={currentPart}
        form={partDialog.form}
        setForm={partDialog.setForm}
        isSubmitting={isSubmitting}
        onSubmit={handlePartSubmit}
      />

      <OrderDialog
        isOpen={orderDialog.isOpen}
        onOpenChange={orderDialog.handleOpenChange}
        currentOrder={currentOrder}
        form={orderDialog.form}
        setForm={orderDialog.setForm}
        isSubmitting={isSubmitting}
        onSubmit={handleOrderSubmit}
      />

      <DiscardChangesDialog
        isOpen={buildDialog.showDiscardDialog}
        onOpenChange={buildDialog.setShowDiscardDialog}
        onDiscard={buildDialog.closeImmediately}
        description="You have unsaved edits in the current build form."
      />

      <DiscardChangesDialog
        isOpen={partDialog.showDiscardDialog}
        onOpenChange={partDialog.setShowDiscardDialog}
        onDiscard={partDialog.closeImmediately}
        description="You have unsaved edits in the current part form."
      />

      <DiscardChangesDialog
        isOpen={orderDialog.showDiscardDialog}
        onOpenChange={orderDialog.setShowDiscardDialog}
        onDiscard={orderDialog.closeImmediately}
        description="You have unsaved edits in the current purchase form."
      />

      <DeleteConfirmDialog
        isOpen={isBuildDeleteDialogOpen}
        onClose={setIsBuildDeleteDialogOpen}
        onConfirm={handleBuildDelete}
        isDeleting={isSubmitting}
        title="Delete Build"
        description="This build will be removed permanently."
      />

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isSubmitting}
      />
    </div>
  )
}
