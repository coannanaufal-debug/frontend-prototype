// Europe PMC article search adapter. Keyless, hosted on www.ebi.ac.uk.
//
// Verified API shape: GET .../webservices/rest/search?query=...&format=json&
// resultType=core&pageSize=N -> resultList.result[]. `resultType=core` is
// required for abstractText. Publisher is not returned, so the journal title
// is used as a fallback. pageSize is capped at 100.

import { normalizeEuropePmcResult } from '../normalize'
import type { Paper } from '../schemas/paper'
import type { Adapter, AdapterQuery, AdapterResult } from './types'

const ENDPOINT = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search'
const USER_AGENT =
  'JurnalRakAggregator/1.0 (academic paper aggregation prototype; contact: admin@jurnarak.local)'
const TIMEOUT_MS = 6_000
const PAGE_SIZE = 100

function escapeQuery(value: string): string {
  return value.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim()
}

function buildUrl(query: AdapterQuery): string {
  const url = new URL(ENDPOINT)
  const doi = query.doi ? escapeQuery(query.doi) : ''
  const q = escapeQuery(query.q ?? '')
  // A DOI is an exact lookup; everything else is a free-text search. `*:*`
  // is the match-all query used when there is no search term, sorted by
  // citation count so a metadata-only request still returns useful results.
  const term = doi ? `DOI:"${doi}"` : q || '*:*'
  url.searchParams.set('query', term)
  url.searchParams.set('format', 'json')
  url.searchParams.set('resultType', 'core')
  url.searchParams.set('pageSize', String(PAGE_SIZE))
  if (!doi && !q) url.searchParams.set('sort', 'CITED desc')
  return url.toString()
}

export const fetchEuropePmc: Adapter = async (query: AdapterQuery): Promise<AdapterResult> => {
  let response: Response
  try {
    response = await fetch(buildUrl(query), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { papers: [], status: 'down', warning: `Europe PMC tidak dapat dijangkau: ${detail}` }
  }

  if (response.status === 429) {
    return {
      papers: [],
      status: 'degraded',
      warning: 'Europe PMC membatasi permintaan (429); hasil mungkin tidak lengkap',
    }
  }

  if (!response.ok) {
    return {
      papers: [],
      status: 'down',
      warning: `Europe PMC tidak tersedia (HTTP ${response.status}); hasil bersumber dari penyedia lain`,
    }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return {
      papers: [],
      status: 'down',
      warning: 'Europe PMC mengembalikan respons JSON yang tidak valid',
    }
  }

  const results = (payload as { resultList?: { result?: unknown } } | null)?.resultList?.result
  if (!Array.isArray(results)) {
    return { papers: [], status: 'down', warning: 'Europe PMC tidak menyertakan daftar hasil' }
  }

  const papers: Paper[] = []
  let skipped = 0
  for (const result of results) {
    const paper = normalizeEuropePmcResult(result)
    if (paper) papers.push(paper)
    else skipped += 1
  }

  return {
    papers,
    status: skipped > 0 ? 'degraded' : 'ok',
    warning:
      skipped > 0
        ? `Europe PMC melewati ${skipped} artikel tanpa DOI yang dapat digunakan`
        : undefined,
  }
}
