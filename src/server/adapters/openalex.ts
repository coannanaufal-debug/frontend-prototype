// OpenAlex works adapter. No API key is required; when OPENALEX_API_KEY is set
// it is sent as `?api_key=`. `mailto` was retired upstream in Feb 2026 and is
// deliberately not sent. `url` is not a valid select field and is never used.

import { normalizeOpenAlexWork, stripDoiUrl } from '../normalize'
import type { Paper } from '../schemas/paper'
import type { Adapter, AdapterQuery, AdapterResult } from './types'

const ENDPOINT = 'https://api.openalex.org/works'
const USER_AGENT =
  'JurnalRakAggregator/1.0 (academic paper aggregation prototype; contact: admin@jurnarak.local)'
const TIMEOUT_MS = 6_000
// OpenAlex caps per_page at 100. Aggregate paginates after merging/deduping.
const PER_PAGE = 100
const SELECT = [
  'id',
  'doi',
  'display_name',
  'publication_year',
  'authorships',
  'primary_location',
  'open_access',
  'cited_by_count',
  'abstract_inverted_index',
].join(',')

function buildUrl(query: AdapterQuery): string {
  const url = new URL(ENDPOINT)

  if (query.doi) {
    // Exact DOI lookup for the detail route.
    url.searchParams.set('filter', `doi:https://doi.org/${stripDoiUrl(query.doi)}`)
  } else if (query.q?.trim()) {
    url.searchParams.set('search', query.q.trim())
  }

  url.searchParams.set('per_page', String(PER_PAGE))
  url.searchParams.set('select', SELECT)

  const apiKey = process.env.OPENALEX_API_KEY
  if (typeof apiKey === 'string' && apiKey.trim()) {
    url.searchParams.set('api_key', apiKey.trim())
  }

  return url.toString()
}

export const fetchOpenAlex: Adapter = async (query: AdapterQuery): Promise<AdapterResult> => {
  let response: Response
  try {
    response = await fetch(buildUrl(query), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { papers: [], status: 'down', warning: `OpenAlex tidak dapat dijangkau: ${detail}` }
  }

  if (!response.ok) {
    return {
      papers: [],
      status: response.status === 429 ? 'degraded' : 'down',
      warning:
        response.status === 401 || response.status === 403
          ? 'OpenAlex menolak kunci API; hasil bersumber dari penyedia lain'
          : `OpenAlex tidak tersedia (HTTP ${response.status}); hasil bersumber dari penyedia lain`,
    }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return {
      papers: [],
      status: 'down',
      warning: 'OpenAlex mengembalikan respons JSON yang tidak valid',
    }
  }

  if (!payload || typeof payload !== 'object') {
    return { papers: [], status: 'down', warning: 'OpenAlex mengembalikan respons yang tidak dikenal' }
  }

  const results = (payload as { results?: unknown }).results
  if (!Array.isArray(results)) {
    return { papers: [], status: 'down', warning: 'OpenAlex tidak menyertakan daftar hasil' }
  }

  const papers: Paper[] = []
  let skipped = 0
  for (const work of results) {
    const paper = normalizeOpenAlexWork(work)
    if (paper) papers.push(paper)
    else skipped += 1
  }

  return {
    papers,
    status: skipped > 0 ? 'degraded' : 'ok',
    warning:
      skipped > 0
        ? `OpenAlex melewati ${skipped} karya tanpa DOI yang dapat digunakan`
        : undefined,
  }
}
