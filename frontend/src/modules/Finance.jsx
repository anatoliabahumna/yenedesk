import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { FinanceOverview } from './components/FinanceOverview'
import { TransactionList } from './components/TransactionList'
import { CategoryList } from './components/CategoryList'
import { CategoryDialog } from './components/CategoryDialog'
import { TransactionDialog } from './components/TransactionDialog'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { useFinanceData } from '@/hooks/useFinanceData'
import { getLocalDateString } from '@/lib/dates'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'categories', label: 'Categories' },
]

export default function Finance({ embedded = false } = {}) {
  const { toast } = useToast()
  const { categories, transactions, isLoading, saveCategory, saveTransaction, deleteItem } = useFinanceData(toast)

  const [activeTab, setActiveTab] = useState('overview')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)

  const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false)
  const [currentCategory, setCurrentCategory] = useState(null)
  const [categoryForm, setCategoryForm] = useState({ name: '', kind: 'expense' })
  const originalCategoryForm = useRef({ name: '', kind: 'expense' })

  const [isTransactionDialogOpen, setIsTransactionDialogOpen] = useState(false)
  const [currentTransaction, setCurrentTransaction] = useState(null)
  const [transactionForm, setTransactionForm] = useState({
    category_id: '',
    amount: '',
    date: getLocalDateString(),
    note: '',
  })
  const originalTransactionForm = useRef({
    category_id: '',
    amount: '',
    date: getLocalDateString(),
    note: '',
  })

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [deleteType, setDeleteType] = useState(null)
  const [formErrors, setFormErrors] = useState({})

  useEffect(() => {
    const categoryChanges =
      categoryForm.name !== originalCategoryForm.current.name ||
      categoryForm.kind !== originalCategoryForm.current.kind

    const transactionChanges =
      transactionForm.category_id !== originalTransactionForm.current.category_id ||
      transactionForm.amount !== originalTransactionForm.current.amount ||
      transactionForm.date !== originalTransactionForm.current.date ||
      transactionForm.note !== originalTransactionForm.current.note

    setHasUnsavedChanges(categoryChanges || transactionChanges)
  }, [categoryForm, transactionForm])

  const validateCategoryForm = () => {
    const errors = {}
    if (!categoryForm.name.trim()) errors.name = 'Category name is required'
    if (categoryForm.name.length > 50) errors.name = 'Name must be under 50 characters'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const validateTransactionForm = () => {
    const errors = {}
    if (!transactionForm.category_id) errors.category_id = 'Please select a category'
    if (!transactionForm.amount || parseFloat(transactionForm.amount) <= 0) errors.amount = 'Amount must be greater than 0'
    if (!transactionForm.date) errors.date = 'Date is required'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleCategorySubmit = async (event) => {
    event.preventDefault()
    if (!validateCategoryForm()) return

    setIsSubmitting(true)
    try {
      await saveCategory(categoryForm, currentCategory)
      setIsCategoryDialogOpen(false)
      setCategoryForm({ name: '', kind: 'expense' })
      setCurrentCategory(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentCategory ? 'Category updated' : 'Category created')
    } catch (error) {
      toast.error('Failed to save category', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleTransactionSubmit = async (event) => {
    event.preventDefault()
    if (!validateTransactionForm()) return

    setIsSubmitting(true)
    try {
      await saveTransaction(transactionForm, currentTransaction)
      setIsTransactionDialogOpen(false)
      setTransactionForm({ category_id: '', amount: '', date: getLocalDateString(), note: '' })
      setCurrentTransaction(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentTransaction ? 'Transaction updated' : 'Transaction created')
    } catch (error) {
      toast.error('Failed to save transaction', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      await deleteItem(itemToDelete, deleteType)
      setIsDeleteDialogOpen(false)
      setItemToDelete(null)
    } catch (error) {
      toast.error('Failed to delete item', error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const openNewCategory = () => {
    setCurrentCategory(null)
    setCategoryForm({ name: '', kind: 'expense' })
    originalCategoryForm.current = { name: '', kind: 'expense' }
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsCategoryDialogOpen(true)
  }

  const openEditCategory = (category) => {
    setCurrentCategory(category)
    setCategoryForm({ name: category.name, kind: category.kind })
    originalCategoryForm.current = { name: category.name, kind: category.kind }
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsCategoryDialogOpen(true)
  }

  const openNewTransaction = () => {
    const nextForm = {
      category_id: categories[0]?.id || '',
      amount: '',
      date: getLocalDateString(),
      note: '',
    }
    setCurrentTransaction(null)
    setTransactionForm(nextForm)
    originalTransactionForm.current = { ...nextForm }
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsTransactionDialogOpen(true)
  }

  const openEditTransaction = (transaction) => {
    const nextForm = {
      category_id: transaction.category_id,
      amount: transaction.amount,
      date: transaction.date,
      note: transaction.note || '',
    }
    setCurrentTransaction(transaction)
    setTransactionForm(nextForm)
    originalTransactionForm.current = { ...nextForm }
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsTransactionDialogOpen(true)
  }

  const confirmCloseDialog = () => {
    setShowUnsavedWarning(false)
    setIsCategoryDialogOpen(false)
    setIsTransactionDialogOpen(false)
    setCategoryForm({ name: '', kind: 'expense' })
    setTransactionForm({ category_id: '', amount: '', date: getLocalDateString(), note: '' })
    setHasUnsavedChanges(false)
    setFormErrors({})
  }

  const handleCategoryDialogClose = (isOpen) => {
    if (!isOpen && hasUnsavedChanges) {
      setShowUnsavedWarning(true)
      return
    }
    setIsCategoryDialogOpen(isOpen)
  }

  const handleTransactionDialogClose = (isOpen) => {
    if (!isOpen && hasUnsavedChanges) {
      setShowUnsavedWarning(true)
      return
    }
    setIsTransactionDialogOpen(isOpen)
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/50" />
        <div className="surface-panel overflow-hidden">
          <div className="h-12 w-full border-b border-border/50 bg-muted/20" />
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-16 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-24 animate-pulse rounded bg-muted/60" />
              <div className="h-6 w-20 animate-pulse rounded-full bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-full max-w-[200px] animate-pulse rounded bg-muted/40" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {embedded ? null : (
        <PageHeader
          title="Finance"
          description="Track income, expenses, and category-level spending."
          actions={<SegmentedControl items={TABS} value={activeTab} onChange={setActiveTab} />}
        />
      )}

      {embedded ? (
        <SegmentedControl items={TABS} value={activeTab} onChange={setActiveTab} />
      ) : null}

      {activeTab === 'overview' ? <FinanceOverview transactions={transactions} categories={categories} /> : null}
      {activeTab === 'transactions' ? (
        <TransactionList
          transactions={transactions}
          onEdit={openEditTransaction}
          onDelete={(transaction) => {
            setItemToDelete(transaction)
            setDeleteType('transaction')
            setIsDeleteDialogOpen(true)
          }}
          onNew={openNewTransaction}
        />
      ) : null}
      {activeTab === 'categories' ? (
        <CategoryList
          categories={categories}
          transactions={transactions}
          onEdit={openEditCategory}
          onDelete={(category) => {
            setItemToDelete(category)
            setDeleteType('category')
            setIsDeleteDialogOpen(true)
          }}
          onNew={openNewCategory}
        />
      ) : null}

      <CategoryDialog
        isOpen={isCategoryDialogOpen}
        onOpenChange={handleCategoryDialogClose}
        currentCategory={currentCategory}
        form={categoryForm}
        setForm={setCategoryForm}
        formErrors={formErrors}
        isSubmitting={isSubmitting}
        onSubmit={handleCategorySubmit}
      />

      <TransactionDialog
        isOpen={isTransactionDialogOpen}
        onOpenChange={handleTransactionDialogClose}
        currentTransaction={currentTransaction}
        form={transactionForm}
        setForm={setTransactionForm}
        formErrors={formErrors}
        isSubmitting={isSubmitting}
        onSubmit={handleTransactionSubmit}
        categories={categories}
      />

      <Dialog open={showUnsavedWarning} onOpenChange={setShowUnsavedWarning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard Changes</DialogTitle>
            <DialogDescription>You have unsaved edits in the current form.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnsavedWarning(false)}>
              Keep Editing
            </Button>
            <Button variant="destructive" onClick={confirmCloseDialog}>
              Discard Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />
    </div>
  )
}
