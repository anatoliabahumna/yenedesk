import { useCallback, useEffect, useState } from 'react'
import { apiJson, apiJsonRequest, apiRequest } from '@/lib/api'

function normalizeCurrency(value) {
  if (value === '' || value === null || value === undefined) {
    return 0
  }

  const normalizedValue = Number(value)
  return Number.isFinite(normalizedValue) ? normalizedValue : NaN
}

function normalizePartPayload(form, buildId) {
  return {
    build_id: buildId,
    category: String(form.category || '').trim(),
    part_name: String(form.part_name || '').trim(),
    store: String(form.store || '').trim(),
    price: normalizeCurrency(form.price),
    url: String(form.url || '').trim(),
    note: String(form.note || ''),
  }
}

function normalizeOrderPayload(form, buildId) {
  return {
    build_id: buildId,
    item: String(form.item || '').trim(),
    date: form.date,
    store: String(form.store || '').trim(),
    price: normalizeCurrency(form.price),
    status: form.status,
    courier: String(form.courier || '').trim(),
    tracking_number: String(form.tracking_number || '').trim(),
    note: String(form.note || ''),
  }
}

function normalizeImportedPart(part, index, buildId) {
  if (!part || typeof part !== 'object' || Array.isArray(part)) {
    return { row: index + 1, error: 'Row must be an object.' }
  }

  const payload = normalizePartPayload(part, buildId)

  if (!payload.category || !payload.part_name) {
    return { row: index + 1, error: 'Category and part name are required.' }
  }

  if (!Number.isFinite(payload.price) || payload.price < 0) {
    return { row: index + 1, error: 'Price must be a non-negative number.' }
  }

  return { row: index + 1, payload }
}

export function usePCBuilderData(toast) {
  const [builds, setBuilds] = useState([])
  const [currentBuildId, setCurrentBuildId] = useState(null)
  const [parts, setParts] = useState([])
  const [orders, setOrders] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const loadBuilds = useCallback(async () => {
    try {
      const list = await apiJson('/api/pc/builds', {}, 'Failed to load builds')
      setBuilds(list)

      const savedId = Number(window.localStorage.getItem('pcCurrentBuildId'))
      const initialId = list.find((build) => build.id === savedId)?.id || list[0]?.id || null
      setCurrentBuildId(initialId)
    } catch (error) {
      toast.error('Failed to load builds', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  const fetchData = useCallback(async (buildId, signal) => {
    if (!buildId) {
      setParts([])
      setOrders([])
      setIsLoading(false)
      return
    }

    try {
      setIsLoading(true)
      const [partsData, ordersData] = await Promise.all([
        apiJson(`/api/pc/parts?build_id=${buildId}`, { signal }, 'Failed to load parts'),
        apiJson(`/api/pc/orders?build_id=${buildId}`, { signal }, 'Failed to load orders'),
      ])

      setParts(partsData)
      setOrders(Array.isArray(ordersData) ? ordersData : [])
    } catch (error) {
      if (error.name !== 'AbortError') toast.error('Failed to load build data', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    loadBuilds()
  }, [loadBuilds])

  useEffect(() => {
    if (!currentBuildId) return undefined

    window.localStorage.setItem('pcCurrentBuildId', String(currentBuildId))

    const abortController = new AbortController()
    fetchData(currentBuildId, abortController.signal)
    return () => abortController.abort()
  }, [currentBuildId, fetchData])

  const saveBuild = async (form, mode) => {
    const url = mode === 'new' ? '/api/pc/builds' : `/api/pc/builds/${currentBuildId}`
    const method = mode === 'new' ? 'POST' : 'PATCH'

    const saved = await apiJsonRequest(
      url,
      {
        method,
        body: {
          name: form.name.trim(),
          note: form.note || '',
        },
      },
      'Failed to save build',
    )

    await loadBuilds()
    if (mode === 'new') setCurrentBuildId(saved.id)
    return saved
  }

  const deleteBuild = async (build) => {
    await apiRequest(`/api/pc/builds/${build.id}`, { method: 'DELETE' }, 'Failed to delete build')
    await loadBuilds()
  }

  const savePart = async (form, currentPart) => {
    if (!currentBuildId) {
      throw new Error('Select a build before saving parts')
    }

    const url = currentPart ? `/api/pc/parts/${currentPart.id}` : '/api/pc/parts'
    const method = currentPart ? 'PATCH' : 'POST'

    await apiJsonRequest(
      url,
      {
        method,
        body: normalizePartPayload(form, currentBuildId),
      },
      'Failed to save part',
    )

    await fetchData(currentBuildId)
  }

  const quickAddPart = async (partData) => {
    if (!currentBuildId) {
      throw new Error('Select a build before adding parts')
    }

    await apiJsonRequest(
      '/api/pc/parts',
      {
        method: 'POST',
        body: normalizePartPayload(partData, currentBuildId),
      },
      'Failed to add part',
    )

    await fetchData(currentBuildId)
  }

  const importParts = async (importedParts) => {
    if (!currentBuildId) {
      throw new Error('Select a build before importing parts')
    }

    const invalidRows = []
    const failedRows = []
    let importedCount = 0

    for (const [index, part] of importedParts.entries()) {
      const normalized = normalizeImportedPart(part, index, currentBuildId)

      if (normalized.error) {
        invalidRows.push({ row: normalized.row, message: normalized.error })
        continue
      }

      try {
        await apiJsonRequest(
          '/api/pc/parts',
          {
            method: 'POST',
            body: normalized.payload,
          },
          'Failed to import part',
        )
        importedCount += 1
      } catch (error) {
        failedRows.push({ row: normalized.row, message: error.message })
      }
    }

    if (importedCount > 0) {
      await fetchData(currentBuildId)
    }

    return {
      failedRows,
      importedCount,
      invalidRows,
    }
  }

  const saveOrder = async (form, currentOrder) => {
    if (!currentBuildId) {
      throw new Error('Select a build before saving orders')
    }

    const url = currentOrder ? `/api/pc/orders/${currentOrder.id}` : '/api/pc/orders'
    const method = currentOrder ? 'PATCH' : 'POST'

    await apiJsonRequest(
      url,
      {
        method,
        body: normalizeOrderPayload(form, currentBuildId),
      },
      'Failed to save order',
    )

    await fetchData(currentBuildId)
  }

  const updateOrderStatus = async (order, nextStatus) => {
    await apiJsonRequest(
      `/api/pc/orders/${order.id}`,
      {
        method: 'PATCH',
        body: { status: nextStatus },
      },
      'Failed to update order status',
    )

    setOrders((currentOrders) =>
      currentOrders.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)),
    )
  }

  const deleteItem = async (item, type) => {
    const url = type === 'part' ? `/api/pc/parts/${item.id}` : `/api/pc/orders/${item.id}`
    await apiRequest(url, { method: 'DELETE' }, 'Failed to delete item')
    await fetchData(currentBuildId)
  }

  return {
    builds,
    currentBuildId,
    setCurrentBuildId,
    parts,
    orders,
    isLoading,
    saveBuild,
    deleteBuild,
    savePart,
    quickAddPart,
    importParts,
    saveOrder,
    updateOrderStatus,
    deleteItem,
  }
}
