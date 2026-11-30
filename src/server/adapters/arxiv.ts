// arXiv Atom API adapter. Keyless and dependency-free: the Atom XML is parsed
// with small, defensive regex helpers rather than an external parser.
//
// Verified API shape: GET https://export.arxiv.org/api/query?search_query=all:...
// &start=0&max_results=N&sortBy=submittedDate&sortOrder=descending.
// TOU allows at most 1 request every 3 seconds, so a module-level throttle
// reserves the next slot before any fetch. Upstream errors are delivered as
// HTTP 200 Atom feeds containing <entry><title>Error</title>, which are
// detected and reported as `down`.

import { normalizeArxivEntry } from '../normalize'
import type { Paper } from '../schemas/paper'
import type { Adapter, AdapterQuery, AdapterResult } from './types'

const ENDPOINT = 'https://export.arxiv.org/api/query'
const USER_AGENT =
  'JurnalRakAggregator/1.0 (academic paper aggregation prototype; contact: admin@jurnarak.local)'
const TIMEOUT_MS = 6_000
const MAX_RESULTS = 100
const MIN_INTERVAL_MS = 3_000

let nextAllowedAt = 0

/** Reserve a request slot and wait until the 3-second TOU interval has passed. */
async function waitForSlot(): Promise<void> {
  const now = Date.now()
  const wait = Math.max(0, nextAllowedAt - now)
  nextAllowedAt = Math.max(now, nextAllowedAt) + MIN_INTERVAL_MS
  if (wait > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, wait))
  }
}

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return ''
  try {
    return String.fromCodePoint(code)
  } catch {
    return ''
  }
}

function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&(?:apos|#39);/g, "'")
    .replace(/&amp;/g, '&')
}

function cleanXml(value: string): string {
  return decodeEntities(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function matchText(block: string, pattern: RegExp): string {
  const match = pattern.exec(block)
  return match ? (match[1] ?? '') : ''
}

/** arXiv exposes DOIs either as <arxiv:doi> or as a link[@title='doi']. */
function doiFromLinks(block: string): string {
  for (const tag of block.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/\btitle\s*=\s*(["'])doi\1/i.test(tag)) continue
    const href = /\bhref\s*=\s*(["'])([^"']*)\1/i.exec(tag)
    if (href?.[2]) return cleanXml(href[2])
  }
  return ''
}

function buildUrl(query: AdapterQuery): string {
  const url = new URL(ENDPOINT)

  let term = (query.doi ?? query.q ?? '').trim().replace(/["\\]/g, ' ').replace(/\s+/g, ' ')
  // Detail lookups arrive with a synthesized 10.48550/arXiv.<id> DOI; search
  // the bare arXiv id instead of the DOI string.
  const arxivId = /^10\.48550\/arxiv\.(.+)$/i.exec(term)
  if (arxivId?.[1]) term = arxivId[1].replace(/v\d+$/i, '')

  // No search term: a broad fallback so source-only filtering returns recent
  // papers instead of nothing (dates still come from the existing sort below).
  if (!term) term = 'research'

  url.searchParams.set('search_query', `all:${term}`)
  url.searchParams.set('start', '0')
  url.searchParams.set('max_results', String(MAX_RESULTS))
  url.searchParams.set('sortBy', 'submittedDate')
  url.searchParams.set('sortOrder', 'descending')
  return url.toString()
}

export const fetchArxiv: Adapter = async (query: AdapterQuery): Promise<AdapterResult> => {
  // arXiv is open access by definition, so a closed-access-only request needs
  // no upstream call. An empty search term is handled by buildUrl's broad
  // fallback, so it no longer short-circuits here.
  if (query.openAccess === false) {
    return { papers: [], status: 'ok' }
  }

  await waitForSlot()

  let response: Response
  try {
    response = await fetch(buildUrl(query), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/atom+xml' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { papers: [], status: 'down', warning: `arXiv tidak dapat dijangkau: ${detail}` }
  }

  if (response.status === 429) {
    return {
      papers: [],
      status: 'degraded',
      warning: 'arXiv membatasi permintaan (429); hasil mungkin tidak lengkap',
    }
  }

  if (!response.ok) {
    return {
      papers: [],
      status: 'down',
      warning: `arXiv tidak tersedia (HTTP ${response.status}); hasil bersumber dari penyedia lain`,
    }
  }

  let xml: string
  try {
    xml = await response.text()
  } catch {
    return { papers: [], status: 'down', warning: 'arXiv mengembalikan respons Atom yang tidak valid' }
  }

  if (!/<feed\b/i.test(xml)) {
    return { papers: [], status: 'down', warning: 'arXiv tidak mengembalikan feed Atom' }
  }

  const entries = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? []
  const papers: Paper[] = []
  let skipped = 0

  for (const block of entries) {
    const title = cleanXml(matchText(block, /<title\b[^>]*>([\s\S]*?)<\/title>/i))
    // Upstream failures are HTTP 200 feeds whose only entry is titled "Error".
    if (title.toLowerCase() === 'error') {
      return {
        papers: [],
        status: 'down',
        warning: 'arXiv mengembalikan entri kesalahan; hasil bersumber dari penyedia lain',
      }
    }

    const summary = cleanXml(matchText(block, /<summary\b[^>]*>([\s\S]*?)<\/summary>/i))
    const authors = (block.match(/<author\b[\s\S]*?<\/author>/gi) ?? [])
      .map((author) => cleanXml(matchText(author, /<name\b[^>]*>([\s\S]*?)<\/name>/i)))
      .filter(Boolean)
      .slice(0, 50)
    const published = cleanXml(matchText(block, /<published\b[^>]*>([\s\S]*?)<\/published>/i))
    const id = cleanXml(matchText(block, /<id\b[^>]*>([\s\S]*?)<\/id>/i))
    const doiTag = cleanXml(matchText(block, /<arxiv:doi\b[^>]*>([\s\S]*?)<\/arxiv:doi>/i))
    const journalRef = cleanXml(
      matchText(block, /<arxiv:journal_ref\b[^>]*>([\s\S]*?)<\/arxiv:journal_ref>/i),
    )

    const paper = normalizeArxivEntry({
      title,
      summary,
      authors,
      published,
      doi: doiTag || doiFromLinks(block),
      journalRef,
      id,
    })
    if (paper) papers.push(paper)
    else skipped += 1
  }

  return {
    papers,
    status: skipped > 0 ? 'degraded' : 'ok',
    warning:
      skipped > 0
        ? `arXiv melewati ${skipped} entri tanpa pengenal yang dapat digunakan`
        : undefined,
  }
}
