import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PCBuilder from './PCBuilder'
import { renderWithProviders } from '@/test/test-utils'
import { mockJsonResponse } from '@/test/http'

describe('PCBuilder', () => {
  it('syncs budget to the active build and reports partial import failures', async () => {
    const builds = [
      { id: 1, name: 'Desk Build', note: '' },
      { id: 2, name: 'Travel Build', note: '' },
    ]
    const partsByBuild = {
      1: [{ id: 1, build_id: 1, category: 'CPU', part_name: 'Ryzen 7', price: 300 }],
      2: [],
    }
    const ordersByBuild = {
      1: [],
      2: [],
    }

    window.localStorage.setItem('pcCurrentBuildId', '1')
    window.localStorage.setItem('pcBudget_1', '1200')
    window.localStorage.setItem('pcBudget_2', '2300')

    global.fetch = vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET'

      if (url === '/api/pc/builds' && method === 'GET') {
        return mockJsonResponse(builds)
      }

      if (url.startsWith('/api/pc/parts?build_id=') && method === 'GET') {
        const buildId = Number(new URL(url, 'http://localhost').searchParams.get('build_id'))
        return mockJsonResponse(partsByBuild[buildId] || [])
      }

      if (url.startsWith('/api/pc/orders?build_id=') && method === 'GET') {
        const buildId = Number(new URL(url, 'http://localhost').searchParams.get('build_id'))
        return mockJsonResponse(ordersByBuild[buildId] || [])
      }

      if (url === '/api/pc/parts' && method === 'POST') {
        const payload = JSON.parse(options.body)
        const list = partsByBuild[payload.build_id]
        const saved = { id: list.length + 10, ...payload }
        list.push(saved)
        return mockJsonResponse(saved, { status: 201 })
      }

      throw new Error(`Unhandled request: ${method} ${url}`)
    })

    const { container, toast } = renderWithProviders(<PCBuilder />)

    await screen.findByText('PC Builder')

    const budgetInput = screen.getByPlaceholderText('Budget target')
    await waitFor(() => expect(budgetInput).toHaveValue(1200))

    fireEvent.change(container.querySelector('select[name="current_build"]'), {
      target: { value: '2' },
    })

    await waitFor(() => expect(budgetInput).toHaveValue(2300))

    const importInput = container.querySelector('input[type="file"]')
    const importFile = new File(
      [
        JSON.stringify({
          parts: [
            { category: 'GPU', part_name: 'RTX 5080', price: 999 },
            { category: '', part_name: 'Invalid Part', price: 25 },
          ],
        }),
      ],
      'parts.json',
      { type: 'application/json' },
    )

    fireEvent.change(importInput, {
      target: { files: [importFile] },
    })

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1))
    expect(toast.warning.mock.calls[0][0]).toBe('Import completed with issues')
    expect(toast.warning.mock.calls[0][1]).toContain('1 imported, 1 invalid, 0 failed.')
    expect(toast.success).not.toHaveBeenCalledWith('Import completed')
  })
})
