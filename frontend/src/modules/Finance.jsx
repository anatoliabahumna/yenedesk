import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useToast } from '@/components/ui/use-toast'
import { FinanceOverview } from './components/FinanceOverview'
import { TransactionList } from './components/TransactionList'
import { CategoryList } from './components/CategoryList'
import { CategoryDialog } from './components/CategoryDialog'
import { TransactionDialog } from './components/TransactionDialog'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { DiscardChangesDialog } from '@/components/app/DiscardChangesDialog'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { useFinanceData } from '@/hooks/useFinanceData'
import { useFormDialogState } from '@/hooks/useFormDialogState'
import { getLocalDateString } from '@/lib/dates'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'categories', label: 'Categories' },
]

function createCategoryForm() {
  return { name: '', kind: 'expense' }
}

function createTransactionForm(categoryId = '') {
  return {
    category_id: categoryId,
    amount: '',
    date: getLocalDateString(),
    note: '',
  }
}

export default function Finance() {
  const { toast } = useToast()
  const { categories, transactions, isLoading, saveCategory, saveTransaction, deleteItem } = useFinanceData(toast)

  const [activeTab, setActiveTab] = useState('overview')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [currentCategory, setCurrentCategory] = useState(null)
  const [currentTransaction, setCurrentTransaction] = useState(null)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [deleteType, setDeleteType] = useState(null)
  const [categoryErrors, setCategoryErrors] = useState({})
  const [transactionErrors, setTransactionErrors] = useState({})

  const categoryDialog = useFormDialogState(createCategoryForm, {
    onReset: () => {
      setCurrentCategory(null)
      setCategoryErrors({})
    },
  })

  const transactionDialog = useFormDialogState(() => createTransactionForm(categories[0]?.id || ''), {
    onReset: () => {
      setCurrentTransaction(null)
      setTransactionErrors({})
    },
  })

  const validateCategoryForm = () => {
    const errors = {}
    if (!categoryDialog.form.name.trim()) errors.name = 'Category name is required'
    if (categoryDialog.form.name.length > 50) errors.name = 'Name must be under 50 characters'
    setCategoryErrors(errors)
    return Object.keys(errors).length === 0
  }

  const validateTransactionForm = () => {
    const errors = {}
    if (!transactionDialog.form.category_id) errors.category_id = 'Please select a category'
    if (!transactionDialog.form.amount || parseFloat(transactionDialog.form.amount) <= 0) errors.amount = 'Amount must be greater than 0'
    if (!transactionDialog.form.date) errors.date = 'Date is required'
    setTransactionErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleCategorySubmit = async (event) => {
    event.preventDefault()
    if (!validateCategoryForm()) return

    setIsSubmitting(true)
    try {
      await saveCategory(categoryDialog.form, currentCategory)
      categoryDialog.closeImmediately()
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
      await saveTransaction(transactionDialog.form, currentTransaction)
      transactionDialog.closeImmediately()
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
    categoryDialog.openNew()
  }

  const openEditCategory = (category) => {
    setCurrentCategory(category)
    categoryDialog.openWithForm({ name: category.name, kind: category.kind })
  }

  const openNewTransaction = () => {
    setCurrentTransaction(null)
    transactionDialog.openWithForm(createTransactionForm(categories[0]?.id || ''))
  }

  const openEditTransaction = (transaction) => {
    setCurrentTransaction(transaction)
    transactionDialog.openWithForm({
      category_id: transaction.category_id,
      amount: transaction.amount,
      date: transaction.date,
      note: transaction.note || '',
    })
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
      <PageHeader
        title="Finance"
        description="Track income, expenses, and the categories that shape your spending."
        actions={<SegmentedControl items={TABS} value={activeTab} onChange={setActiveTab} />}
      />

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
        isOpen={categoryDialog.isOpen}
        onOpenChange={categoryDialog.handleOpenChange}
        currentCategory={currentCategory}
        form={categoryDialog.form}
        setForm={categoryDialog.setForm}
        formErrors={categoryErrors}
        isSubmitting={isSubmitting}
        onSubmit={handleCategorySubmit}
      />

      <TransactionDialog
        isOpen={transactionDialog.isOpen}
        onOpenChange={transactionDialog.handleOpenChange}
        currentTransaction={currentTransaction}
        form={transactionDialog.form}
        setForm={transactionDialog.setForm}
        formErrors={transactionErrors}
        isSubmitting={isSubmitting}
        onSubmit={handleTransactionSubmit}
        categories={categories}
      />

      <DiscardChangesDialog
        isOpen={categoryDialog.showDiscardDialog}
        onOpenChange={categoryDialog.setShowDiscardDialog}
        onDiscard={categoryDialog.closeImmediately}
        description="You have unsaved edits in the current category form."
      />

      <DiscardChangesDialog
        isOpen={transactionDialog.showDiscardDialog}
        onOpenChange={transactionDialog.setShowDiscardDialog}
        onDiscard={transactionDialog.closeImmediately}
        description="You have unsaved edits in the current transaction form."
      />

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />
    </div>
  )
}
