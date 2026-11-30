// Aggregation layer: fan out to upstream adapters, normalize, dedupe by DOI,
// filter/sort/paginate, and report per-source health. A failing source is
// isolated — it contributes a `down`/`degraded` status and a warning, never a
// thrown error that would break the whole response.

import { MOCK_PAPERS } from '../data/mockPapers'
import { fetchArxiv } from './adapters/arxiv'
import { fetchCrossref } from './adapters/crossref'
import { fetchDoaj } from './adapters/doaj'
import { fetchEuropePmc } from './adapters/europe-pmc'
import { fetchOpenAlex } from './adapters/openalex'
import { fetchScopus } from './adapters/scopus'
import { fetchSinta } from './adapters/sinta'
import type { Adapter, AdapterQuery } from './adapters/types'
import { getCachedPapers, normalizeDoi, setCachedPapers } from './cache/paperCache'
import { doiKey } from './normalize'
import {
  paperSchema,
  type Paper,
  type PaperListResponse,
  type PapersQuery,
  type Source,
  type SourceStatusValue,
} from './schemas/paper'

/** Raised only when every upstream is unavailable and no papers were found. */
export class AllUpstreamsUnavailableError extends Error {
  constructor(message = 'All upstream sources are unavailable') {
    super(message)
    this.name = 'AllUpstreamsUnavailableError'
  }
}

export type MockScenario = 'default' | 'upstream-down' | 'all-down'

export interface SearchOptions {
  scenario?: MockScenario
  /** Exact-DOI lookup used by the detail route. */
  doi?: string
}

interface AdapterDefinition {
  source: Source
  run: Adapter
}

// Google Scholar has no official API: the OpenAlex adapter backs that
// UI-visible source label (see normalize.ts for the mapping decision). The
// standalone Google Scholar stub remains available for contract completeness.
const ADAPTERS: AdapterDefinition[] = [
  { source: 'Scopus', run: fetchScopus },
  { source: 'Sinta', run: fetchSinta },
  { source: 'DOAJ', run: fetchDoaj },
  { source: 'Google Scholar', run: fetchOpenAlex },
  { source: 'Crossref', run: fetchCrossref },
  { source: 'Europe PMC', run: fetchEuropePmc },
  { source: 'arXiv', run: fetchArxiv },
]

const ALL_SOURCES: Source[] = [
  'Scopus',
  'Sinta',
  'DOAJ',
  'Google Scholar',
  'Crossref',
  'Europe PMC',
  'arXiv',
]

const QUERY_TTL_MS = 60_000

interface CacheEntry {
  value: PaperListResponse
  fetchedAt: number
}

const queryCache = new Map<string, CacheEntry>()

function keyFor(query: PapersQuery, options: SearchOptions): string {
  return JSON.stringify({ query, scenario: options.scenario ?? 'default', doi: options.doi ?? null })
}

function failureWarning(source: Source): string {
  return `${source} upstream unavailable; results are partial`
}

/** Merge a paper into a DOI-keyed map, unioning source labels on collision. */
function mergePaper(map: Map<string, Paper>, paper: Paper): void {
  const key = normalizeDoi(paper.doi)
  if (!key) return

  const existing = map.get(key)
  if (!existing) {
    map.set(key, { ...paper })
    return
  }

  map.set(key, {
    ...existing,
    title: existing.title || paper.title,
    authors: existing.authors.length ? existing.authors : paper.authors,
    year: Math.max(existing.year, paper.year),
    journal: existing.journal || paper.journal,
    abstract: existing.abstract.length >= paper.abstract.length ? existing.abstract : paper.abstract,
    citations: Math.max(existing.citations, paper.citations),
    openAccess: existing.openAccess || paper.openAccess,
    publisher: existing.publisher || paper.publisher,
    sources: Array.from(new Set<Source>([...existing.sources, ...paper.sources])),
  })
}

function matchesFilters(paper: Paper, query: PapersQuery, exactDoi: string): boolean {
  if (exactDoi && normalizeDoi(paper.doi) !== exactDoi) return false
  if (query.category && query.category !== 'all' && paper.category !== query.category) return false
  if (query.source && query.source !== 'all' && !paper.sources.includes(query.source)) return false
  if (query.openAccess !== undefined && paper.openAccess !== (query.openAccess === 'true')) {
    return false
  }

  const term = query.q?.trim().toLowerCase()
  if (term) {
    const haystack = [paper.title, paper.journal, paper.doi, paper.abstract, ...paper.authors]
      .join(' ')
      .toLowerCase()
    const tokens = term.split(/\s+/).filter(Boolean)
    if (!tokens.every((token) => haystack.includes(token))) return false
  }

  return true
}

/**
 * Search all enabled adapters and return a contract-shaped paper list.
 * Mock scenarios are honored locally so the saved Postman examples remain
 * reproducible against a plain dev server as well as against a Postman mock.
 */
export async function searchPapers(
  query: PapersQuery,
  options: SearchOptions = {},
): Promise<PaperListResponse> {
  const cacheKey = keyFor(query, options)
  const cached = queryCache.get(cacheKey)
  if (cached && Date.now() - cached.fetchedAt < QUERY_TTL_MS) return cached.value

  const scenario = options.scenario ?? 'default'

  if (scenario === 'all-down') {
    queryCache.delete(cacheKey)
    throw new AllUpstreamsUnavailableError()
  }

  const adapterQuery: AdapterQuery = {
    q: query.q,
    category: query.category,
    openAccess: query.openAccess === undefined ? undefined : query.openAccess === 'true',
    doi: options.doi ? doiKey(options.doi) : undefined,
  }

  // `upstream-down` simulates one live source failing; the remaining source
  // still supplies partial results, which should be a 200 with warnings.
  const activeAdapters =
    scenario === 'upstream-down'
      ? ADAPTERS.filter(({ source }) => source !== 'Google Scholar')
      : ADAPTERS

  const settled = await Promise.allSettled(activeAdapters.map(({ run }) => run(adapterQuery)))

  const sourceStatus: Record<string, SourceStatusValue> = {}
  const warnings: string[] = []
  const byDoi = new Map<string, Paper>()

  settled.forEach((result, index) => {
    const source = activeAdapters[index].source

    if (result.status === 'rejected') {
      sourceStatus[source] = 'down'
      warnings.push(failureWarning(source))
      return
    }

    const outcome = result.value
    sourceStatus[source] = outcome.status
    if (outcome.warning) warnings.push(outcome.warning)
    for (const paper of outcome.papers) mergePaper(byDoi, paper)
  })

  if (scenario === 'upstream-down') {
    sourceStatus['Google Scholar'] = 'down'
    if (!warnings.includes(failureWarning('Google Scholar'))) {
      warnings.push(failureWarning('Google Scholar'))
    }
  }

  // Adapters that were never run still need a status entry.
  for (const source of ALL_SOURCES) {
    if (!(source in sourceStatus)) {
      sourceStatus[source] = 'down'
      warnings.push(failureWarning(source))
    }
  }

  const exactDoi = options.doi ? doiKey(options.doi) : ''
  const filtered = Array.from(byDoi.values()).filter((paper) =>
    matchesFilters(paper, query, exactDoi),
  )

  filtered.sort(
    (a, b) => b.year - a.year || b.citations - a.citations || a.title.localeCompare(b.title),
  )

  if (filtered.length === 0 && ALL_SOURCES.every((source) => sourceStatus[source] === 'down')) {
    queryCache.delete(cacheKey)
    throw new AllUpstreamsUnavailableError()
  }

  const total = filtered.length
  const start = Math.max(0, (query.page - 1) * query.limit)
  const response: PaperListResponse = {
    data: filtered.slice(start, start + query.limit),
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      sourceStatus,
      warnings,
    },
  }

  queryCache.set(cacheKey, { value: response, fetchedAt: Date.now() })
  return response
}

/** Extract a DOI from a paper id (`oa-`/`doaj-`/`cr-`/`epmc-`/`arxiv-` prefix) or a raw DOI. */
export function doiFromId(id: string): string {
  let decoded = id
  try {
    decoded = decodeURIComponent(id)
  } catch {
    // Use the raw id when it is not percent-encoded.
  }

  const candidates = [decoded, decoded.replace(/^(?:oa|doaj|cr|epmc|arxiv)-/i, '')]
  for (const candidate of candidates) {
    const key = normalizeDoi(candidate)
    if (/^10\.\d{4,9}\//i.test(key)) return key
  }
  return ''
}

function isPaper(value: unknown): value is Paper {
  return paperSchema.safeParse(value).success
}

/**
 * Detail lookup: cached DOI payload first, then known mock ids (the prototype
 * UI deep-links to p1..p6), then a live DOI search through the aggregate layer.
 * Fresh live results are written back through the shared cache helper.
 */
export async function findPaperById(id: string): Promise<Paper | null> {
  const doi = doiFromId(id)

  if (doi) {
    try {
      const cached = await getCachedPapers([doi])
      const hit = cached.get(doi)
      if (isPaper(hit)) return hit
    } catch (error) {
      console.warn('[jurnal-rak/aggregate] Cache read failed; continuing with live lookup.', error)
    }
  }

  const mock = MOCK_PAPERS.find(
    (paper) => paper.id === id || (doi && normalizeDoi(paper.doi) === doi),
  )
  if (mock) return mock

  if (!doi) return null

  const response = await searchPapers({ page: 1, limit: 100 }, { doi })
  const match = response.data.find((paper) => normalizeDoi(paper.doi) === doi)
  if (!match) return null

  try {
    await setCachedPapers([{ doi, payload: match }])
  } catch (error) {
    console.warn('[jurnal-rak/aggregate] Cache write failed; returning live result.', error)
  }

  return match
}

/** Papers used by the metadata routes, falling back to the bundled dataset. */
export async function getMetadataPapers(): Promise<Paper[]> {
  try {
    const response = await searchPapers({ page: 1, limit: 100 })
    return response.data.length ? response.data : MOCK_PAPERS
  } catch {
    return MOCK_PAPERS
  }
}
