import { useEffect, useState } from 'react'
import { Cpu, Edit, Plus, Settings, Trash2 } from 'lucide-react'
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
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { EmptyState } from '@/components/app/EmptyState'
import { usePCBuilderData } from '@/hooks/usePCBuilderData'
import { getLocalDateString } from '@/lib/dates'

const TABS = [
  { id: 'plan', label: 'Plan' },
  { id: 'procurement', label: 'Procurement' },
  { id: 'status', label: 'Build Status' },
]

const ORDER_STATUS_SEQUENCE = ['ordered', 'shipped', 'delivered', 'returned', 'cancelled']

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
  const [budget, setBudget] = useState(() => window.localStorage.getItem(`pcBudget_${currentBuildId}`) || '')

  const [isBuildDialogOpen, setIsBuildDialogOpen] = useState(false)
  const [buildDialogMode, setBuildDialogMode] = useState('new')
  const [buildForm, setBuildForm] = useState({ name: '', note: '' })
  const [isBuildDeleteDialogOpen, setIsBuildDeleteDialogOpen] = useState(false)
  const [buildToDelete, setBuildToDelete] = useState(null)

  const [isPartDialogOpen, setIsPartDialogOpen] = useState(false)
  const [currentPart, setCurrentPart] = useState(null)
  const [partForm, setPartForm] = useState({ category: '', part_name: '', store: '', price: '', url: '', note: '' })

  const [isOrderDialogOpen, setIsOrderDialogOpen] = useState(false)
  const [currentOrder, setCurrentOrder] = useState(null)
  const [orderForm, setOrderForm] = useState({
    item: '', date: getLocalDateString(), store: '', price: '', status: 'ordered', courier: '', tracking_number: '', note: '',
  })

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [deleteType, setDeleteType] = useState(null)

  const currentBuild = builds.find((b) => b.id === currentBuildId)

  useEffect(() => {
    setBudget(window.localStorage.getItem(`pcBudget_${currentBuildId}`) || '')
  }, [currentBuildId])

  const handleBuildSubmit = async (event) => {
    event.preventDefault()
    if (!buildForm.name.trim()) return toast.warning('Build name is required')
    try {
      setIsSubmitting(true)
      await saveBuild(buildForm, buildDialogMode)
      setIsBuildDialogOpen(false)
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
    if (!partForm.category || !partForm.part_name) return toast.warning('Category and part name are required')
    try {
      setIsSubmitting(true)
      await savePart(partForm, currentPart)
      setIsPartDialogOpen(false)
      setPartForm({ category: '', part_name: '', store: '', price: '', url: '', note: '' })
      setCurrentPart(null)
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
    if (!orderForm.item || !orderForm.date || !orderForm.store) return toast.warning('Item, date, and store are required')
    try {
      setIsSubmitting(true)
      await saveOrder(orderForm, currentOrder)
      setIsOrderDialogOpen(false)
      setOrderForm({ item: '', date: getLocalDateString(), store: '', price: '', status: 'ordered', courier: '', tracking_number: '', note: '' })
      setCurrentOrder(null)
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
      toast.error('Failed to update status', error.message)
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
        <div className="h-20 w-full animate-pulse rounded-xl bg-muted/50" />
        <div className="h-10 w-72 animate-pulse rounded-md bg-muted/50" />
        <div className="surface-panel overflow-hidden">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-14 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-20 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-32 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!builds.length) {
    return (
      <div className="space-y-5">
        <PageHeader title="PC Builder" description="Plan, procure, and track PC builds." />
        <EmptyState
          icon={Cpu}
          title="No builds yet"
          description="Create your first build to start planning components."
          action={
            <Button onClick={() => { setBuildDialogMode('new'); setBuildForm({ name: '', note: '' }); setIsBuildDialogOpen(true) }}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Build
            </Button>
          }
        />
        <BuildDialog isOpen={isBuildDialogOpen} onOpenChange={setIsBuildDialogOpen} mode={buildDialogMode} form={buildForm} setForm={setBuildForm} isSubmitting={isSubmitting} onSubmit={handleBuildSubmit} />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="PC Builder"
        description="Plan, procure, and track PC builds."
        actions={
          <div className="flex items-center gap-2">
            <Select
              value={currentBuildId || ''}
              onChange={(e) => setCurrentBuildId(Number(e.target.value))}
              name="current_build"
              className="min-w-[180px]"
            >
              {builds.map((build) => (
                <option key={build.id} value={build.id}>{build.name}</option>
              ))}
            </Select>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={() => { setBuildDialogMode('new'); setBuildForm({ name: '', note: '' }); setIsBuildDialogOpen(true) }}
              aria-label="New build"
            >
              <Plus className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={() => {
                if (!currentBuild) return
                setBuildDialogMode('rename')
                setBuildForm({ name: currentBuild.name, note: currentBuild.note || '' })
                setIsBuildDialogOpen(true)
              }}
              aria-label="Edit build"
            >
              <Settings className="h-4 w-4" />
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
          onAdd={() => { setPartForm({ category: '', part_name: '', store: '', price: '', url: '', note: '' }); setCurrentPart(null); setIsPartDialogOpen(true) }}
          onEdit={(part) => { setPartForm({ ...part, price: part.price || '' }); setCurrentPart(part); setIsPartDialogOpen(true) }}
          onDelete={(part) => { setItemToDelete(part); setDeleteType('part'); setIsDeleteDialogOpen(true) }}
          onQuickAdd={handleQuickAdd}
          onExport={handleExport}
          onImport={handleImport}
        />
      ) : null}

      {activeTab === 'procurement' ? (
        <OrderList
          orders={orders}
          onAdd={() => { setOrderForm({ item: '', date: getLocalDateString(), store: '', price: '', status: 'ordered', courier: '', tracking_number: '', note: '' }); setCurrentOrder(null); setIsOrderDialogOpen(true) }}
          onEdit={(order) => { setOrderForm({ ...order, price: order.price || '' }); setCurrentOrder(order); setIsOrderDialogOpen(true) }}
          onDelete={(order) => { setItemToDelete(order); setDeleteType('order'); setIsDeleteDialogOpen(true) }}
          onStatusChange={handleStatusChange}
        />
      ) : null}

      {activeTab === 'status' ? <BuildStatus parts={parts} orders={orders} /> : null}

      <BuildDialog isOpen={isBuildDialogOpen} onOpenChange={setIsBuildDialogOpen} mode={buildDialogMode} form={buildForm} setForm={setBuildForm} isSubmitting={isSubmitting} onSubmit={handleBuildSubmit} />
      <PartDialog isOpen={isPartDialogOpen} onOpenChange={setIsPartDialogOpen} currentPart={currentPart} form={partForm} setForm={setPartForm} isSubmitting={isSubmitting} onSubmit={handlePartSubmit} />
      <OrderDialog isOpen={isOrderDialogOpen} onOpenChange={setIsOrderDialogOpen} currentOrder={currentOrder} form={orderForm} setForm={setOrderForm} isSubmitting={isSubmitting} onSubmit={handleOrderSubmit} />

      <DeleteConfirmDialog isOpen={isDeleteDialogOpen} onClose={setIsDeleteDialogOpen} onConfirm={handleDelete} isDeleting={isSubmitting} description="This item will be removed permanently." />
      <DeleteConfirmDialog isOpen={isBuildDeleteDialogOpen} onClose={setIsBuildDeleteDialogOpen} onConfirm={handleBuildDelete} isDeleting={isSubmitting} title="Delete Build" description={buildToDelete ? `Delete "${buildToDelete.name}" permanently.` : 'Delete the selected build permanently.'} />
    </div>
  )
}
