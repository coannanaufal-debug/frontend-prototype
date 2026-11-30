// src/hooks/usePapers.ts — fetches the aggregation API with a local fallback.
import { useEffect, useState } from 'react'

import { MOCK_PAPERS } from '../data/mockPapers'
import type { Category, Paper, Source } from '../types'

export type SourceStatusValue = 'ok' | 'degraded' | 'down'

export interface PapersMeta {
  total: number
  page: number
  limit: number
  sourceStatus: Record<string, SourceStatusValue>
  warnings: string[]
}

export interface UsePapersParams {
  query?: string
  category?: Category
  source?: Source | 'all'
  openAccess?: boolean
  page?: number
  limit?: number
}

export interface UsePapersResult {
  papers: Paper[]
  meta: PapersMeta | null
  loading: boolean
  error: Error | null
  /** True when local mock data is being served because the API was unavailable. */
  usingFallback: boolean
  /** True when the API responded successfully but reported partial upstream data. */
  degraded: boolean
}

interface PapersState {
  papers: Paper[]
  meta: PapersMeta | null
  loading: boolean
  error: Error | null
  usingFallback: boolean
}

function isPaperListResponse(value: unknown): value is { data: Paper[]; meta: PapersMeta } {
  if (!value || typeof value !== 'object') return false
  const candidate = value as { data?: unknown; meta?: unknown }
  if (!Array.isArray(candidate.data)) return false
  if (!candidate.meta || typeof candidate.meta !== 'object') return false
  const meta = candidate.meta as { warnings?: unknown }
  return Array.isArray(meta.warnings)
}

/**
 * Loads papers from GET /api/papers. Only `query` is debounced (~250ms);
 * changing any other filter refetches immediately. Stale in-flight requests
 * are aborted so a slower previous request cannot overwrite newer results.
 *
 * Any failure (network error, non-2xx response, 502 upstream outage, or an
 * unexpected payload) falls back to the bundled MOCK_PAPERS so the workspace
 * stays usable.
 */
export function usePapers(params: UsePapersParams = {}): UsePapersResult {
  const {
    query = '',
    category = 'all',
    source = 'all',
    openAccess = false,
    page = 1,
    limit = 20,
  } = params

  const [debouncedQuery, setDebouncedQuery] = useState(query)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250)
    return () => clearTimeout(timer)
  }, [query])

  const [state, setState] = useState<PapersState>({
    papers: MOCK_PAPERS,
    meta: null,
    loading: true,
    error: null,
    usingFallback: true,
  })

  useEffect(() => {
    const controller = new AbortController()

    const searchParams = new URLSearchParams()
    const trimmedQuery = debouncedQuery.trim()
    if (trimmedQuery) searchParams.set('q', trimmedQuery)
    if (category && category !== 'all') searchParams.set('category', category)
    if (source && source !== 'all') searchParams.set('source', source)
    if (openAccess) searchParams.set('openAccess', 'true')
    searchParams.set('page', String(page))
    searchParams.set('limit', String(limit))

    // Keep the currently displayed papers visible while a new request runs;
    // only the loading flag changes until the response arrives.
    setState((prev) => ({ ...prev, loading: true }))

    fetch(`/api/papers?${searchParams.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (response.status === 502) {
          throw new Error('Upstream aggregator unavailable (502)')
        }
        if (!response.ok) {
          throw new Error(`Aggregation request failed (${response.status})`)
        }
        const body: unknown = await response.json()
        if (!isPaperListResponse(body)) {
          throw new Error('Unexpected aggregation response payload')
        }
        return body
      })
      .then((body) => {
        if (controller.signal.aborted) return
        setState({
          papers: body.data,
          meta: body.meta,
          loading: false,
          error: null,
          usingFallback: false,
        })
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setState({
          papers: MOCK_PAPERS,
          meta: null,
          loading: false,
          error: reason instanceof Error ? reason : new Error(String(reason)),
          usingFallback: true,
        })
      })

    return () => controller.abort()
  }, [debouncedQuery, category, source, openAccess, page, limit])

  return {
    ...state,
    degraded: !state.usingFallback && Boolean(state.meta?.warnings.length),
  }
}
