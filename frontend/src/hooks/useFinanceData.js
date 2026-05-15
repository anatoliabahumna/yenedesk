import { useCallback, useEffect, useState } from 'react'
import { apiJson, apiJsonRequest, apiRequest } from '@/lib/api'

function normalizeTransactionPayload(form) {
  return {
    category_id: Number(form.category_id),
    amount: Number(form.amount),
    date: form.date,
    note: form.note || '',
  }
}

export function useFinanceData(toast) {
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchData = useCallback(async (signal) => {
    try {
      setIsLoading(true)
      const [categoriesData, transactionsData] = await Promise.all([
        apiJson('/api/finance/categories', { signal }, 'Failed to load finance categories'),
        apiJson('/api/finance/transactions', { signal }, 'Failed to load finance transactions'),
      ])

      setCategories(categoriesData)
      setTransactions(transactionsData)
    } catch (error) {
      if (error.name !== 'AbortError') toast.error('Failed to load finance data', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    const abortController = new AbortController()
    fetchData(abortController.signal)
    return () => abortController.abort()
  }, [fetchData])

  const saveCategory = async (form, currentCategory) => {
    const url = currentCategory ? `/api/finance/categories/${currentCategory.id}` : '/api/finance/categories'
    const method = currentCategory ? 'PATCH' : 'POST'

    await apiJsonRequest(url, { method, body: form }, currentCategory ? 'Failed to save category' : 'Failed to create category')
    await fetchData()
  }

  const saveTransaction = async (form, currentTransaction) => {
    const url = currentTransaction ? `/api/finance/transactions/${currentTransaction.id}` : '/api/finance/transactions'
    const method = currentTransaction ? 'PATCH' : 'POST'

    await apiJsonRequest(
      url,
      { method, body: normalizeTransactionPayload(form) },
      currentTransaction ? 'Failed to save transaction' : 'Failed to create transaction',
    )
    await fetchData()
  }

  const deleteItem = async (item, type) => {
    const url = type === 'category'
      ? `/api/finance/categories/${item.id}`
      : `/api/finance/transactions/${item.id}`

    try {
      await apiRequest(url, { method: 'DELETE' }, 'Failed to delete item')
    } catch (error) {
      if (error.status === 409 && type === 'category') {
        toast.warning('Cannot delete category', 'Delete or move its transactions first.')
        return
      }

      throw error
    }

    toast.success(type === 'category' ? 'Category deleted' : 'Transaction deleted')
    await fetchData()
  }

  return { categories, transactions, isLoading, fetchData, saveCategory, saveTransaction, deleteItem }
}
