// Crossref works adapter. Keyless; CROSSREF_MAILTO opts into the polite pool.
//
// Verified API shape: GET https://api.crossref.org/works?query.title=...&rows=N&
// select=...&mailto=... -> JSON message.items[]. A descriptive User-Agent is
// required. The public pool is roughly 1 req/s and returns 429s under load, so
// this adapter issues at most one request per aggregation and reports 429 as
// `degraded` (partial results) rather than throwing.

import { normalizeCrossrefItem } from '../normalize'
import type { Paper } from '../schemas/paper'
import type { Adapter, AdapterQuery, AdapterResult } from './types'

const ENDPOINT = 'https://api.crossref.org/works'
const USER_AGENT =
  'JurnalRakAggregator/1.0 (academic paper aggregation prototype; contact: admin@jurnarak.local)'
const TIMEOUT_MS = 6_000
const ROWS = 100
const SELECT = [
  'DOI',
  'title',
  'author',
  'issued',
  'published',
  'container-title',
  'publisher',
  'is-referenced-by-count',
  'license',
].join(',')

function buildUrl(query: AdapterQuery): string {
  const url = new URL(ENDPOINT)
  if ((query.doi ?? query.q ?? '').trim()) {
    url.searchParams.set('query.title', query.doi ?? query.q ?? '')
  } else {
    // No search term: request recent journal articles rather than an empty
    // title query, which the public pool cannot meaningfully match.
    url.searchParams.set('filter', 'type:journal-article')
    url.searchParams.set('sort', 'published')
    url.searchParams.set('order', 'desc')
  }
  url.searchParams.set('rows', String(ROWS))
  url.searchParams.set('select', SELECT)

  const mailto = process.env.CROSSREF_MAILTO?.trim()
  if (mailto) url.searchParams.set('mailto', mailto)

  return url.toString()
}

export const fetchCrossref: Adapter = async (query: AdapterQuery): Promise<AdapterResult> => {
  let response: Response
  try {
    response = await fetch(buildUrl(query), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { papers: [], status: 'down', warning: `Crossref tidak dapat dijangkau: ${detail}` }
  }

  if (response.status === 429) {
    return {
      papers: [],
      status: 'degraded',
      warning: 'Crossref membatasi permintaan (429); hasil mungkin tidak lengkap',
    }
  }

  if (!response.ok) {
    return {
      papers: [],
      status: 'down',
      warning: `Crossref tidak tersedia (HTTP ${response.status}); hasil bersumber dari penyedia lain`,
    }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return {
      papers: [],
      status: 'down',
      warning: 'Crossref mengembalikan respons JSON yang tidak valid',
    }
  }

  const items = (payload as { message?: { items?: unknown } } | null)?.message?.items
  if (!Array.isArray(items)) {
    return { papers: [], status: 'down', warning: 'Crossref tidak menyertakan daftar hasil' }
  }

  const papers: Paper[] = []
  let skipped = 0
  for (const item of items) {
    const paper = normalizeCrossrefItem(item)
    if (paper) papers.push(paper)
    else skipped += 1
  }

  return {
    papers,
    status: skipped > 0 ? 'degraded' : 'ok',
    warning:
      skipped > 0
        ? `Crossref melewati ${skipped} karya tanpa DOI yang dapat digunakan`
        : undefined,
  }
}
