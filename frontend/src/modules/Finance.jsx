import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCcw, Upload, Repeat2, WalletCards } from 'lucide-react'
import { Masthead } from '@/components/app/Masthead'
import { Meter } from '@/components/data/Meter'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ListRow } from '@/components/ui/list-row'
import { Surface } from '@/components/ui/surface'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/use-toast'
import { TransactionList } from './components/TransactionList'
import { CategoryList } from './components/CategoryList'
import { EmptyState } from '@/components/app/EmptyState'
import { CategoryDialog } from './components/CategoryDialog'
import { TransactionDialog } from './components/TransactionDialog'
import { RecurringDrawer } from './components/RecurringDrawer'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { SegmentedControl, SegmentedPanel } from '@/components/app/SegmentedControl'
import { useFinanceData } from '@/hooks/useFinanceData'
import { apiJsonRequest } from '@/lib/api'
import { getLocalDateString } from '@/lib/dates'
import { formatCurrency, formatMonthYear } from '@/lib/formatters'
import { queryKeys } from '@/lib/query'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'recurring', label: 'Recurring' },
  { id: 'import', label: 'Import' },
  { id: 'categories', label: 'Categories' },
]

const FinanceOverview = lazy(() => import('./components/FinanceOverview').then((module) => ({ default: module.FinanceOverview })))

function currentMonth() {
  return new Date().toISOString().slice(0, 7)
}

function BudgetPanel({ summary, categories, onSetBudget }) {
  const expenseCategories = categories.filter((category) => category.kind === 'expense')
  return (
    <div className="space-y-4">
      <Surface className="p-5">
        <p className="text-sm font-semibold text-foreground">{summary?.sentence || 'Set budgets to see monthly pacing.'}</p>
      </Surface>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {expenseCategories.map((category) => {
          const budgetRow = summary?.categories?.find((row) => Number(row.category_id) === Number(category.id))
          const spent = Number(budgetRow?.spent || 0)
          const budget = Number(budgetRow?.budget || 0)
          const ratio = budget ? Math.min(spent / budget, 1.5) : 0
          const tone = ratio > 1 ? 'bg-danger' : ratio >= 0.8 ? 'bg-warning' : 'bg-success'
          return (
            <Surface key={category.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-foreground">{category.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatCurrency(spent)} spent{budget ? ` of ${formatCurrency(budget)}` : ''}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => onSetBudget(category, budget)}>
                  {budget ? 'Edit' : 'Set'}
                </Button>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
                <div className={`h-full ${tone}`} style={{ width: `${Math.min(ratio * 100, 100)}%` }} />
              </div>
            </Surface>
          )
        })}
      </div>
    </div>
  )
}

function RecurringPanel({ recurring, onAction, onNew }) {
  if (!recurring.length) {
    return (
      <EmptyState
        icon={Repeat2}
        title="No recurring transactions yet"
        description="Add rent, subscriptions, or transfers that repeat on a schedule."
        action={(
          <Button type="button" onClick={onNew}>
            <Repeat2 className="h-4 w-4" aria-hidden="true" />
            New recurring transaction
          </Button>
        )}
      />
    )
  }

  return (
    <Surface className="space-y-2 p-3">
      {recurring.map((item) => (
        <ListRow
          key={item.id}
          title={`${item.category_name} · ${formatCurrency(item.amount)}`}
          subtitle={`Next ${item.next_due_date} · ${item.recurrence_rule}`}
          leading={<Badge tone={item.active ? 'success' : 'neutral'}>{item.active ? 'Active' : 'Paused'}</Badge>}
          trailing={(
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => onAction(item, 'skip_next')}>Skip next</Button>
              <Button variant="outline" size="sm" onClick={() => onAction(item, item.active ? 'pause' : 'activate')}>
                {item.active ? 'Pause' : 'Activate'}
              </Button>
            </div>
          )}
        />
      ))}
    </Surface>
  )
}

export default function Finance({ embedded = false } = {}) {
  const { toast } = useToast()
  const { categories, transactions, isLoading, isError, error, fetchData, saveCategory, saveTransaction, deleteItem } = useFinanceData(toast)

  const [activeTab, setActiveTab] = useState('overview')
  const [month, setMonth] = useState(currentMonth())
  const [quickAdd, setQuickAdd] = useState('')
  const [importContent, setImportContent] = useState('')
  const [importPreview, setImportPreview] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRecurringDrawerOpen, setIsRecurringDrawerOpen] = useState(false)
  const [isCreatingRecurring, setIsCreatingRecurring] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [budgetEditor, setBudgetEditor] = useState(null)
  const [budgetAmount, setBudgetAmount] = useState('')
  const [isSavingBudget, setIsSavingBudget] = useState(false)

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

  const {
    data: summary = null,
    refetch: reloadFinanceSummary,
  } = useQuery({
    queryKey: queryKeys.financeSummary({ month }),
    queryFn: () => apiJsonRequest(`/api/finance/summary?month=${month}`, {}, 'Failed to load finance summary'),
  })

  const {
    data: recurringData,
    refetch: reloadFinanceRecurring,
  } = useQuery({
    queryKey: queryKeys.financeRecurring,
    queryFn: () => apiJsonRequest('/api/finance/recurring', {}, 'Failed to load recurring transactions'),
  })

  const recurring = Array.isArray(recurringData) ? recurringData : []
  const mastheadStats = useMemo(() => {
    const totals = summary?.totals || {}
    const spend = Number(totals.expense || 0)
    const budgetCap = Number(totals.budget_total || 0)
    const projected = Number(totals.projected_expense || 0)
    const burnPct = budgetCap ? Math.round((spend / budgetCap) * 100) : 0
    const pacePct = budgetCap ? Math.min(100, Math.round((projected / budgetCap) * 100)) : null

    return { spend, budgetCap, burnPct, pacePct }
  }, [summary])

  const loadFinanceExtras = async () => {
    try {
      await Promise.all([reloadFinanceSummary(), reloadFinanceRecurring()])
    } catch (error) {
      toast.error('Failed to load finance extras', error.message)
    }
  }

  useEffect(() => {
    loadFinanceExtras()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, transactions.length, categories.length])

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

  const handleQuickAdd = async (event) => {
    event.preventDefault()
    if (!quickAdd.trim()) return
    try {
      await apiJsonRequest('/api/finance/quick-add', {
        method: 'POST',
        body: { text: quickAdd.trim(), confirm: true },
      }, 'Failed to quick-add transaction')
      setQuickAdd('')
      await Promise.all([loadFinanceExtras(), fetchData()])
      toast.success('Transaction added')
    } catch (error) {
      toast.error('Quick add failed', error.message)
    }
  }

  const setBudget = (category, currentAmount) => {
    setBudgetEditor(category)
    setBudgetAmount(currentAmount ? String(currentAmount) : '')
  }

  const saveBudget = async (event) => {
    event.preventDefault()
    if (!budgetEditor) return

    const amount = Number(budgetAmount)
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('Invalid budget', 'Use a zero or positive amount.')
      return
    }
    setIsSavingBudget(true)
    try {
      await apiJsonRequest(`/api/finance/budgets/${budgetEditor.id}/${month}`, {
        method: 'PUT',
        body: { amount },
      }, 'Failed to save budget')
      setBudgetEditor(null)
      setBudgetAmount('')
      await loadFinanceExtras()
      toast.success('Budget saved')
    } catch (error) {
      toast.error('Budget failed', error.message)
    } finally {
      setIsSavingBudget(false)
    }
  }

  const recurringAction = async (item, action) => {
    try {
      await apiJsonRequest(`/api/finance/recurring/${item.id}`, {
        method: 'PATCH',
        body: { action },
      }, 'Failed to update recurring transaction')
      await loadFinanceExtras()
      toast.success('Recurring transaction updated')
    } catch (error) {
      toast.error('Recurring update failed', error.message)
    }
  }

  const createRecurring = async (payload) => {
    setIsCreatingRecurring(true)
    try {
      await apiJsonRequest('/api/finance/recurring', {
        method: 'POST',
        body: payload,
      }, 'Failed to create recurring transaction')
      await loadFinanceExtras()
      toast.success('Recurring transaction created')
      return true
    } catch (error) {
      toast.error('Recurring create failed', error.message)
      return false
    } finally {
      setIsCreatingRecurring(false)
    }
  }

  const previewImport = async () => {
    if (!importContent.trim()) return
    try {
      const preview = await apiJsonRequest('/api/finance/import/preview', {
        method: 'POST',
        body: { file_name: 'pasted.csv', content: importContent },
      }, 'Failed to preview import')
      setImportPreview(preview)
      toast.success('Import preview ready')
    } catch (error) {
      toast.error('Import preview failed', error.message)
    }
  }

  const commitImport = async () => {
    if (!importPreview) return
    try {
      const result = await apiJsonRequest('/api/finance/import/commit', {
        method: 'POST',
        body: {
          file_id: importPreview.file_id,
          mapping: importPreview.suggested_mapping,
          default_category_id: categories.find((category) => category.kind === 'expense')?.id || null,
        },
      }, 'Failed to import CSV')
      setImportContent('')
      setImportPreview(null)
      await Promise.all([fetchData(), loadFinanceExtras()])
      toast.success(`Imported ${result.inserted} transactions`)
    } catch (error) {
      toast.error('Import failed', error.message)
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
      <div className="space-y-6" role="status" aria-live="polite">
        <span className="sr-only">Loading finance…</span>
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/50" />
        <Surface className="overflow-hidden">
          <div className="h-12 w-full border-b border-border/50 bg-muted/20" />
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-16 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-24 animate-pulse rounded bg-muted/60" />
              <div className="h-6 w-20 animate-pulse rounded-full bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-full max-w-[200px] animate-pulse rounded bg-muted/40" />
            </div>
          ))}
        </Surface>
      </div>
    )
  }

  if (isError) {
    return (
      <Surface role="alert" className="space-y-2 p-5">
        <h2 className="text-sm font-semibold text-foreground">Finance data failed to load</h2>
        <p className="text-sm text-muted-foreground">{error?.message || 'Check the backend and try again.'}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => fetchData()}>
          <RefreshCcw className="h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
      </Surface>
    )
  }

  return (
    <div className="space-y-6">
      {embedded ? null : (
        <Masthead
          module="finance"
          kicker="Accounts"
          title="Finance"
          artifact={(
            <div className="w-full min-w-64 space-y-3 rounded-md border border-border bg-surface-muted/70 p-3 md:w-80">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-data text-xs uppercase text-muted-foreground">{formatMonthYear(`${month}-01`)}</p>
                  <p className="mt-1 font-data text-2xl font-semibold text-foreground">{formatCurrency(mastheadStats.spend)}</p>
                </div>
                <div className="text-right">
                  <p className="font-data text-xs uppercase text-muted-foreground">Budget cap</p>
                  <p className="mt-1 font-data text-sm text-foreground">{mastheadStats.budgetCap ? formatCurrency(mastheadStats.budgetCap) : 'unset'}</p>
                </div>
              </div>
              <Meter
                label="Burn"
                value={mastheadStats.budgetCap ? mastheadStats.spend : 0}
                cap={mastheadStats.budgetCap || 1}
                pacePercent={mastheadStats.pacePct}
                accent="finance"
              />
            </div>
          )}
        >
          Month spend, categories, recurring rules, imports, and transaction forms stay in the same ledger.
        </Masthead>
      )}

      <Surface className="space-y-3 p-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <SegmentedControl
            items={TABS}
            value={activeTab}
            onChange={setActiveTab}
            label="Finance sections"
            semantic="tabs"
            idPrefix="finance-section"
          />
          <div className="grid min-w-0 gap-2 sm:grid-cols-[12rem_minmax(16rem,1fr)] xl:w-[36rem]">
            <Input type="month" value={month} onChange={(event) => setMonth(event.target.value || currentMonth())} aria-label="Finance month" />
            <form onSubmit={handleQuickAdd} className="flex gap-2">
              <Input
                value={quickAdd}
                onChange={(event) => setQuickAdd(event.target.value)}
                placeholder="Quick add: 20 lunch food"
                aria-label="Quick add transaction"
              />
              <Button type="submit" disabled={!quickAdd.trim()}>
                <WalletCards className="h-4 w-4" aria-hidden="true" />
                Add
              </Button>
            </form>
          </div>
        </div>
      </Surface>

      {activeTab === 'overview' ? (
        <SegmentedPanel idPrefix="finance-section" value="overview" className="space-y-4">
          {summary ? (
            <Surface className="p-5">
              <p className="text-base font-semibold text-foreground">{summary.sentence}</p>
            </Surface>
          ) : null}
          <Suspense fallback={<Surface className="h-80 animate-pulse" />}>
            <FinanceOverview transactions={transactions} categories={categories} summary={summary} />
          </Suspense>
        </SegmentedPanel>
      ) : null}
      {activeTab === 'transactions' ? (
        <SegmentedPanel idPrefix="finance-section" value="transactions">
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
        </SegmentedPanel>
      ) : null}
      {activeTab === 'budgets' ? (
        <SegmentedPanel idPrefix="finance-section" value="budgets">
          <BudgetPanel month={month} summary={summary} categories={categories} onSetBudget={setBudget} />
        </SegmentedPanel>
      ) : null}
      {activeTab === 'recurring' ? (
        <SegmentedPanel idPrefix="finance-section" value="recurring" className="space-y-4">
          {recurring.length ? (
            <div className="flex justify-end">
              <Button type="button" onClick={() => setIsRecurringDrawerOpen(true)}>
                <Repeat2 className="h-4 w-4" aria-hidden="true" />
                New recurring
              </Button>
            </div>
          ) : null}
          <RecurringPanel recurring={recurring} onAction={recurringAction} onNew={() => setIsRecurringDrawerOpen(true)} />
          <RecurringDrawer
            categories={categories}
            open={isRecurringDrawerOpen}
            onOpenChange={setIsRecurringDrawerOpen}
            onSubmit={createRecurring}
            isSubmitting={isCreatingRecurring}
          />
        </SegmentedPanel>
      ) : null}
      {activeTab === 'import' ? (
        <SegmentedPanel idPrefix="finance-section" value="import" className="space-y-4">
          <Surface className="space-y-3 p-4">
            <Textarea
              value={importContent}
              onChange={(event) => setImportContent(event.target.value)}
              placeholder="Paste CSV content here"
              aria-label="CSV import content"
              className="min-h-48 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={previewImport} disabled={!importContent.trim()}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Preview
              </Button>
              <a
                href={`/api/finance/export?from=${month}-01&to=${month}-31&format=csv`}
                className="inline-flex h-10 items-center justify-center rounded-md border border-border bg-background/90 px-4 py-2 text-sm font-medium text-foreground hover:bg-accent"
              >
                Export CSV
              </a>
            </div>
          </Surface>
          {importPreview ? (
            <Surface className="space-y-3 p-4">
              <p className="text-sm font-semibold text-foreground">Preview: {importPreview.rows.length} sample rows</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead>
                    <tr>{importPreview.headers.map((header) => <th key={header} className="border-b border-border px-2 py-2">{header}</th>)}</tr>
                  </thead>
                  <tbody>
                    {importPreview.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {importPreview.headers.map((header) => <td key={header} className="border-b border-border/40 px-2 py-2">{row[header]}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button onClick={commitImport}>Import transactions</Button>
            </Surface>
          ) : null}
        </SegmentedPanel>
      ) : null}
      {activeTab === 'categories' ? (
        <SegmentedPanel idPrefix="finance-section" value="categories">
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
        </SegmentedPanel>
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
            <DialogTitle>Discard changes</DialogTitle>
            <DialogDescription>You have unsaved edits in the current form.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnsavedWarning(false)}>
              Keep editing
            </Button>
            <Button variant="destructive" onClick={confirmCloseDialog}>
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(budgetEditor)} onOpenChange={(open) => !open && setBudgetEditor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{budgetEditor ? `Budget: ${budgetEditor.name}` : 'Budget'}</DialogTitle>
            <DialogDescription>Set the monthly cap for {formatMonthYear(`${month}-01`)}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveBudget} className="space-y-4">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={budgetAmount}
              onChange={(event) => setBudgetAmount(event.target.value)}
              aria-label="Budget amount"
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBudgetEditor(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingBudget}>
                Save budget
              </Button>
            </DialogFooter>
          </form>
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
