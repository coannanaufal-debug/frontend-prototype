// DOAJ v4 article search adapter.
//
// Verified API shape: GET https://doaj.org/api/search/articles/{encoded query}
// (query in PATH, not ?q=), with `page`, `pageSize` (max 50) and `sort` params.
// No API key is needed for search; the public rate limit is 2 requests/sec, so
// this adapter issues at most one request per aggregation. A descriptive
// User-Agent is required by DOAJ's fair-use policy.

import { normalizeDoajHit } from '../normalize'
import type { Paper } from '../schemas/paper'
import type { Adapter, AdapterQuery, AdapterResult } from './types'

const ENDPOINT = 'https://doaj.org/api/search/articles'
const USER_AGENT =
  'JurnalRakAggregator/1.0 (academic paper aggregation prototype; contact: admin@jurnarak.local)'
const TIMEOUT_MS = 6_000
const PAGE_SIZE = 50

function buildUrl(query: AdapterQuery): string {
  // DOAJ is open access by definition: an explicit "closed access only" filter
  // can be satisfied without calling upstream at all.
  const term = (query.doi ?? query.q ?? '').replace(/[\r\n\t]+/g, ' ').trim() || '*'
  const url = new URL(`${ENDPOINT}/${encodeURIComponent(term)}`)
  url.searchParams.set('page', '1')
  url.searchParams.set('pageSize', String(PAGE_SIZE))
  return url.toString()
}

function warningFor(status: number): string {
  if (status === 429) return 'DOAJ membatasi permintaan (429); hasil mungkin tidak lengkap'
  return `DOAJ tidak tersedia (HTTP ${status}); hasil bersumber dari penyedia lain`
}

export const fetchDoaj: Adapter = async (query: AdapterQuery): Promise<AdapterResult> => {
  if (query.openAccess === false) {
    return { papers: [], status: 'ok' }
  }

  let response: Response
  try {
    response = await fetch(buildUrl(query), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { papers: [], status: 'down', warning: `DOAJ tidak dapat dijangkau: ${detail}` }
  }

  if (!response.ok) {
    return {
      papers: [],
      status: response.status === 429 ? 'degraded' : 'down',
      warning: warningFor(response.status),
    }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return { papers: [], status: 'down', warning: 'DOAJ mengembalikan respons JSON yang tidak valid' }
  }

  if (!payload || typeof payload !== 'object') {
    return { papers: [], status: 'down', warning: 'DOAJ mengembalikan respons yang tidak dikenal' }
  }

  const results = (payload as { results?: unknown }).results
  if (!Array.isArray(results)) {
    return { papers: [], status: 'down', warning: 'DOAJ tidak menyertakan daftar hasil' }
  }

  const papers: Paper[] = []
  let skipped = 0
  for (const hit of results) {
    const paper = normalizeDoajHit(hit)
    if (paper) papers.push(paper)
    else skipped += 1
  }

  return {
    papers,
    status: skipped > 0 ? 'degraded' : 'ok',
    warning:
      skipped > 0
        ? `DOAJ melewati ${skipped} artikel tanpa DOI yang dapat digunakan`
        : undefined,
  }
}
