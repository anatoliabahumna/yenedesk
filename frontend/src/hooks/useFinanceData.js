import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiJson, apiJsonRequest, apiRequest } from '@/lib/api'

const financeQueryKeys = {
  categories: ['finance', 'categories'],
  transactions: ['finance', 'transactions'],
}

function normalizeTransactionPayload(form) {
  return {
    category_id: Number(form.category_id),
    amount: Number(form.amount),
    date: form.date,
    note: form.note || '',
  }
}

export function useFinanceData(toast) {
  const queryClient = useQueryClient()

  const categoriesQuery = useQuery({
    queryKey: financeQueryKeys.categories,
    queryFn: ({ signal }) => apiJson('/api/finance/categories', { signal }, 'Failed to load finance categories'),
  })

  const transactionsQuery = useQuery({
    queryKey: financeQueryKeys.transactions,
    queryFn: ({ signal }) => apiJson('/api/finance/transactions', { signal }, 'Failed to load finance transactions'),
  })

  const fetchData = useCallback(async () => {
    await Promise.all([
      categoriesQuery.refetch(),
      transactionsQuery.refetch(),
    ])
  }, [categoriesQuery, transactionsQuery])

  const invalidateFinance = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: financeQueryKeys.categories }),
      queryClient.invalidateQueries({ queryKey: financeQueryKeys.transactions }),
    ])
  }, [queryClient])

  const saveCategoryMutation = useMutation({
    mutationFn: ({ form, currentCategory }) => {
      const url = currentCategory ? `/api/finance/categories/${currentCategory.id}` : '/api/finance/categories'
      const method = currentCategory ? 'PATCH' : 'POST'

      return apiJsonRequest(url, { method, body: form }, currentCategory ? 'Failed to save category' : 'Failed to create category')
    },
    onSuccess: invalidateFinance,
  })

  const saveTransactionMutation = useMutation({
    mutationFn: ({ form, currentTransaction }) => {
      const url = currentTransaction ? `/api/finance/transactions/${currentTransaction.id}` : '/api/finance/transactions'
      const method = currentTransaction ? 'PATCH' : 'POST'

      return apiJsonRequest(
        url,
        { method, body: normalizeTransactionPayload(form) },
        currentTransaction ? 'Failed to save transaction' : 'Failed to create transaction',
      )
    },
    onSuccess: invalidateFinance,
  })

  const deleteMutation = useMutation({
    mutationFn: async ({ item, type }) => {
      const url = type === 'category'
        ? `/api/finance/categories/${item.id}`
        : `/api/finance/transactions/${item.id}`

      try {
        await apiRequest(url, { method: 'DELETE' }, 'Failed to delete item')
      } catch (error) {
        if (error.status === 409 && type === 'category') {
          toast.warning('Cannot delete category', 'Delete or move its transactions first.')
          return { deleted: false, type }
        }

        throw error
      }

      return { deleted: true, type }
    },
    onSuccess: async (result) => {
      if (!result?.deleted) return

      toast.success(result.type === 'category' ? 'Category deleted' : 'Transaction deleted')
      await invalidateFinance()
    },
  })

  const saveCategory = useCallback(
    (form, currentCategory) => saveCategoryMutation.mutateAsync({ form, currentCategory }),
    [saveCategoryMutation],
  )

  const saveTransaction = useCallback(
    (form, currentTransaction) => saveTransactionMutation.mutateAsync({ form, currentTransaction }),
    [saveTransactionMutation],
  )

  const deleteItem = useCallback(
    (item, type) => deleteMutation.mutateAsync({ item, type }),
    [deleteMutation],
  )

  return {
    categories: categoriesQuery.data || [],
    transactions: transactionsQuery.data || [],
    isLoading: categoriesQuery.isLoading || transactionsQuery.isLoading,
    fetchData,
    saveCategory,
    saveTransaction,
    deleteItem,
  }
}
