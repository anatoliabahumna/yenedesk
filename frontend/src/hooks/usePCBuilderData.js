import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'

export function usePCBuilderData(toast) {
  const [builds, setBuilds] = useState([])
  const [currentBuildId, setCurrentBuildId] = useState(null)
  const [parts, setParts] = useState([])
  const [orders, setOrders] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const loadBuilds = useCallback(async () => {
    try {
      const response = await apiFetch('/api/pc/builds')
      if (!response.ok) throw new Error('Failed to load builds')

      const list = await response.json()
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
    if (!buildId) return

    try {
      setIsLoading(true)
      const [partsResponse, ordersResponse] = await Promise.all([
        apiFetch(`/api/pc/parts?build_id=${buildId}`, { signal }),
        apiFetch(`/api/pc/orders?build_id=${buildId}`, { signal }),
      ])

      if (!partsResponse.ok || !ordersResponse.ok) throw new Error('Failed to fetch build data')

      const [partsData, ordersData] = await Promise.all([partsResponse.json(), ordersResponse.json()])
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

    const response = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })

    if (!response.ok) throw new Error('Failed to save build')

    const saved = await response.json()
    await loadBuilds()
    if (mode === 'new') setCurrentBuildId(saved.id)
    return saved
  }

  const deleteBuild = async (build) => {
    const response = await apiFetch(`/api/pc/builds/${build.id}`, { method: 'DELETE' })
    if (!response.ok) {
      const data = await response.json()
      throw new Error(data.error || 'Failed to delete build')
    }
    await loadBuilds()
  }

  const savePart = async (form, currentPart) => {
    const url = currentPart ? `/api/pc/parts/${currentPart.id}` : '/api/pc/parts'
    const method = currentPart ? 'PATCH' : 'POST'

    const response = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, build_id: currentBuildId }),
    })

    if (!response.ok) throw new Error('Failed to save part')
    await fetchData(currentBuildId)
  }

  const quickAddPart = async (partData) => {
    const response = await apiFetch('/api/pc/parts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...partData, build_id: currentBuildId }),
    })
    if (!response.ok) throw new Error('Failed to add part')
    await fetchData(currentBuildId)
  }

  const importParts = async (importedParts) => {
    for (const part of importedParts) {
      const payload = {
        category: part.category || '',
        part_name: part.part_name || '',
        store: part.store || '',
        price: Number(part.price) || 0,
        url: part.url || '',
        note: part.note || '',
        build_id: currentBuildId,
      }

      if (payload.category && payload.part_name) {
        await apiFetch('/api/pc/parts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      }
    }
    await fetchData(currentBuildId)
  }

  const saveOrder = async (form, currentOrder) => {
    const url = currentOrder ? `/api/pc/orders/${currentOrder.id}` : '/api/pc/orders'
    const method = currentOrder ? 'PATCH' : 'POST'

    const response = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, build_id: currentBuildId }),
    })

    if (!response.ok) throw new Error('Failed to save order')
    await fetchData(currentBuildId)
  }

  const updateOrderStatus = async (order, nextStatus) => {
    const response = await apiFetch(`/api/pc/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    })

    if (!response.ok) throw new Error('Failed to update order status')

    setOrders((currentOrders) =>
      currentOrders.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)),
    )
  }

  const deleteItem = async (item, type) => {
    const url = type === 'part' ? `/api/pc/parts/${item.id}` : `/api/pc/orders/${item.id}`
    const response = await apiFetch(url, { method: 'DELETE' })
    if (!response.ok) throw new Error('Failed to delete item')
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
