import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'

export function useFinanceData(toast) {
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchData = useCallback(async (signal) => {
    try {
      setIsLoading(true)
      const [categoriesResponse, transactionsResponse] = await Promise.all([
        apiFetch('/api/finance/categories', { signal }),
        apiFetch('/api/finance/transactions', { signal }),
      ])

      if (!categoriesResponse.ok || !transactionsResponse.ok) {
        throw new Error('Failed to load finance data')
      }

      const [categoriesData, transactionsData] = await Promise.all([
        categoriesResponse.json(),
        transactionsResponse.json(),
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
    const response = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (!response.ok) throw new Error('Failed to save category')
    await fetchData()
  }

  const saveTransaction = async (form, currentTransaction) => {
    const url = currentTransaction ? `/api/finance/transactions/${currentTransaction.id}` : '/api/finance/transactions'
    const method = currentTransaction ? 'PATCH' : 'POST'
    const response = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (!response.ok) throw new Error('Failed to save transaction')
    await fetchData()
  }

  const deleteItem = async (item, type) => {
    const url = type === 'category'
      ? `/api/finance/categories/${item.id}`
      : `/api/finance/transactions/${item.id}`
    const response = await apiFetch(url, { method: 'DELETE' })

    if (response.status === 409 && type === 'category') {
      toast.warning('Cannot delete category', 'Delete or move its transactions first.')
      return
    }

    if (!response.ok) throw new Error('Failed to delete item')
    toast.success(type === 'category' ? 'Category deleted' : 'Transaction deleted')
    await fetchData()
  }

  return { categories, transactions, isLoading, fetchData, saveCategory, saveTransaction, deleteItem }
}
