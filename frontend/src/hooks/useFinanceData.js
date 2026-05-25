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

function snapshotFinanceQueries(queryClient) {
  return queryClient.getQueriesData({ queryKey: ['finance'] })
}

function rollbackFinanceQueries(queryClient, snapshot) {
  for (const [queryKey, data] of snapshot || []) {
    queryClient.setQueryData(queryKey, data)
  }
}

function sameId(left, right) {
  return String(left) === String(right)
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
    onMutate: async ({ form, currentCategory }) => {
      await queryClient.cancelQueries({ queryKey: ['finance'] })
      const snapshot = snapshotFinanceQueries(queryClient)
      const optimisticId = currentCategory?.id || `pending-${Date.now()}`
      const optimisticCategory = {
        ...(currentCategory || {}),
        id: optimisticId,
        name: form.name,
        kind: form.kind,
      }

      queryClient.setQueryData(financeQueryKeys.categories, (current = []) => {
        if (!Array.isArray(current)) return current
        if (currentCategory) {
          return current.map((category) => (sameId(category.id, currentCategory.id) ? optimisticCategory : category))
        }
        return [optimisticCategory, ...current]
      })

      return { snapshot, optimisticId }
    },
    onSuccess: (savedCategory, _variables, context) => {
      if (!savedCategory || !context?.optimisticId) return
      queryClient.setQueryData(financeQueryKeys.categories, (current = []) => (
        Array.isArray(current)
          ? current.map((category) => (sameId(category.id, context.optimisticId) ? savedCategory : category))
          : current
      ))
    },
    onError: (error, _variables, context) => {
      rollbackFinanceQueries(queryClient, context?.snapshot)
      toast.error('Failed to save category', error.message)
    },
    onSettled: invalidateFinance,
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
    onMutate: async ({ form, currentTransaction }) => {
      await queryClient.cancelQueries({ queryKey: ['finance'] })
      const snapshot = snapshotFinanceQueries(queryClient)
      const optimisticId = currentTransaction?.id || `pending-${Date.now()}`
      const category = (categoriesQuery.data || []).find((item) => sameId(item.id, form.category_id))
      const optimisticTransaction = {
        ...(currentTransaction || {}),
        ...normalizeTransactionPayload(form),
        id: optimisticId,
        category_name: category?.name || currentTransaction?.category_name || 'Category',
        category_kind: category?.kind || currentTransaction?.category_kind || 'expense',
      }

      queryClient.setQueryData(financeQueryKeys.transactions, (current = []) => {
        if (!Array.isArray(current)) return current
        if (currentTransaction) {
          return current.map((transaction) => (sameId(transaction.id, currentTransaction.id) ? optimisticTransaction : transaction))
        }
        return [optimisticTransaction, ...current]
      })

      return { snapshot, optimisticId }
    },
    onSuccess: (savedTransaction, _variables, context) => {
      if (!savedTransaction || !context?.optimisticId) return
      queryClient.setQueryData(financeQueryKeys.transactions, (current = []) => (
        Array.isArray(current)
          ? current.map((transaction) => (sameId(transaction.id, context.optimisticId) ? savedTransaction : transaction))
          : current
      ))
    },
    onError: (error, _variables, context) => {
      rollbackFinanceQueries(queryClient, context?.snapshot)
      toast.error('Failed to save transaction', error.message)
    },
    onSettled: invalidateFinance,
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
    isError: categoriesQuery.isError || transactionsQuery.isError,
    error: categoriesQuery.error || transactionsQuery.error || null,
    fetchData,
    saveCategory,
    saveTransaction,
    deleteItem,
  }
}
