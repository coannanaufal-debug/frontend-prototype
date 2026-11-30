// Convert raw upstream payloads into the Zod-backed Paper shape used throughout
// Jurnal Rak. All parsers are defensive: malformed upstream fields are ignored
// rather than thrown, because a single bad record must not break a whole query.

import type { Category, Paper } from './schemas/paper'

const DOI_RESOLVER = /^https?:\/\/(?:dx\.)?doi\.org\//i

/** Remove a doi.org resolver prefix (OpenAlex returns full DOI URLs). */
export function stripDoiUrl(value: string): string {
  return value.trim().replace(DOI_RESOLVER, '').trim()
}

/** Lowercase DOI used for stable ids, deduplication and cache keys. */
export function doiKey(value: string): string {
  return stripDoiUrl(value).replace(/\s+/g, '').toLowerCase()
}

/** True when the string looks like a DOI rather than an arbitrary identifier. */
export function looksLikeDoi(value: string): boolean {
  return /^10\.\d{4,9}\/\S+/i.test(stripDoiUrl(value))
}

// ---------------------------------------------------------------------------
// Category heuristic
// ---------------------------------------------------------------------------

// Ordered by preference when scores tie: health and engineering terms are more
// specific than the very broad social/humanities vocabulary.
const CATEGORY_KEYWORDS: Array<{ category: Exclude<Category, 'all'>; terms: string[] }> = [
  {
    category: 'kesehatan',
    terms: [
      'health', 'healthcare', 'medical', 'medicine', 'clinical', 'patient', 'patients',
      'hospital', 'disease', 'nursing', 'pharmacy', 'therapy', 'diagnosis', 'vaccine',
      'kesehatan', 'pasien', 'penyakit', 'rumah sakit', 'hipertensi', 'obat', 'perawat',
      'telemedicine', 'epidemi', 'gangguan kesehatan',
    ],
  },
  {
    category: 'teknik-ti',
    terms: [
      'deep learning', 'machine learning', 'federated learning', 'artificial intelligence',
      'computer', 'computing', 'software', 'algorithm', 'algorithms', 'network', 'networks',
      'iot', 'cyber', 'security', 'data mining', 'informatics', 'engineering', 'robotics',
      'komputer', 'informatika', 'teknologi', 'sistem informasi', 'jaringan', 'algoritma',
      'keamanan', 'pemrograman', 'transformer', 'neural',
    ],
  },
  {
    category: 'manajemen',
    terms: [
      'marketing', 'management', 'business', 'economics', 'economic', 'finance', 'financial',
      'banking', 'bank', 'consumer', 'customers', 'turnover', 'leadership', 'supply chain',
      'ekonomi', 'bisnis', 'manajemen', 'pemasaran', 'keuangan', 'perbankan', 'karyawan',
      'konsumen', 'pembelian', 'pendapatan', 'investasi',
    ],
  },
  {
    category: 'sosial-hi',
    terms: [
      'politic', 'politics', 'diplomacy', 'society', 'social', 'cultural', 'culture',
      'history', 'historical', 'education', 'law', 'gender', 'community', 'religion',
      'politik', 'sosial', 'masyarakat', 'budaya', 'pendidikan', 'hukum', 'sejarah',
    ],
  },
]

/**
 * Map free text (title + abstract + journal) onto the five contract categories.
 * Keyword scores are weighted by specificity; when nothing matches we default
 * to `sosial-hi` as the broadest category, per the aggregation requirement.
 */
export function guessCategory(...parts: Array<string | null | undefined>): Category {
  const text = parts.filter(Boolean).join(' ').toLowerCase()

  let best: Category = 'sosial-hi'
  let bestScore = 0

  for (const { category, terms } of CATEGORY_KEYWORDS) {
    let score = 0
    for (const term of terms) {
      let from = 0
      while (true) {
        const at = text.indexOf(term, from)
        if (at === -1) break
        score += 1
        from = at + term.length
      }
    }
    if (score > bestScore) {
      best = category
      bestScore = score
    }
  }

  return best
}

function parseYear(value: unknown): number {
  const year = typeof value === 'number' ? value : Number(value)
  if (Number.isFinite(year) && year > 1900 && year < 2100) return Math.trunc(year)
  return new Date().getFullYear()
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function names(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((entry) => {
      if (typeof entry === 'string') return cleanText(entry)
      if (entry && typeof entry === 'object' && 'name' in entry) {
        return cleanText((entry as { name?: unknown }).name)
      }
      return ''
    })
    .filter(Boolean)
    .slice(0, 50)
}

// ---------------------------------------------------------------------------
// DOAJ
// ---------------------------------------------------------------------------

/** Minimal shape of a DOAJ v4 search hit (bibjson subtree). */
export interface DoajHit {
  bibjson?: {
    title?: unknown
    author?: unknown
    identifier?: unknown
    journal?: unknown
    abstract?: unknown
    year?: unknown
    link?: unknown
  }
}

function doajDoi(hit: DoajHit): string {
  const identifiers = hit.bibjson?.identifier
  if (!Array.isArray(identifiers)) return ''

  for (const entry of identifiers) {
    if (!entry || typeof entry !== 'object') continue
    const type = typeof entry.type === 'string' ? entry.type.toLowerCase() : ''
    const id = typeof entry.id === 'string' ? stripDoiUrl(entry.id) : ''
    if (!id) continue
    if (type === 'doi' || looksLikeDoi(id)) return id
  }
  return ''
}

/** Normalize one DOAJ hit. Returns null when no usable DOI is present. */
export function normalizeDoajHit(hit: unknown): Paper | null {
  if (!hit || typeof hit !== 'object') return null
  const record = hit as DoajHit
  const doi = doajDoi(record)
  if (!doi) return null

  const journal = record.bibjson?.journal
  const journalInfo = (journal && typeof journal === 'object' ? journal : {}) as {
    title?: unknown
    publisher?: unknown
  }
  const title = cleanText(record.bibjson?.title)
  const abstract = cleanText(record.bibjson?.abstract)
  const journalTitle = cleanText(journalInfo.title)
  const publisher = cleanText(journalInfo.publisher)
  const authors = names(record.bibjson?.author)
  const year = parseYear(record.bibjson?.year)

  return {
    id: `doaj-${doiKey(doi)}`,
    title,
    authors,
    year,
    journal: journalTitle || publisher || 'DOAJ',
    doi,
    category: guessCategory(title, abstract, journalTitle),
    // DOAJ inclusion is itself an open-access guarantee; there is no
    // article-level `is_oa` boolean in the DOAJ search response.
    sources: ['DOAJ'],
    openAccess: true,
    abstract,
    citations: 0,
    publisher: publisher || journalTitle || 'DOAJ',
  }
}

// ---------------------------------------------------------------------------
// OpenAlex
// ---------------------------------------------------------------------------

/** Minimal shape of an OpenAlex work; only selected fields are requested. */
export interface OpenAlexWork {
  doi?: string | null
  display_name?: string | null
  title?: string | null
  publication_year?: number | null
  authorships?: unknown
  primary_location?: unknown
  open_access?: { is_oa?: boolean; oa_status?: string } | null
  cited_by_count?: number | null
  abstract_inverted_index?: unknown
}

/** Rebuild an abstract from OpenAlex's position -> word inverted index. */
export function reconstructAbstract(index: unknown): string {
  if (!index || typeof index !== 'object' || Array.isArray(index)) return ''

  const byPosition = new Map<number, string>()
  for (const [word, positions] of Object.entries(index)) {
    if (typeof word !== 'string' || !Array.isArray(positions)) continue
    for (const position of positions) {
      if (typeof position === 'number' && Number.isInteger(position) && position >= 0) {
        byPosition.set(position, word)
      }
    }
  }
  if (byPosition.size === 0) return ''

  const max = Math.min(Math.max(...byPosition.keys()), 20_000)
  const words: string[] = []
  for (let position = 0; position <= max; position += 1) {
    words.push(byPosition.get(position) ?? '')
  }
  return words.join(' ').replace(/\s+/g, ' ').trim()
}

function openAlexAuthors(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return ''
      const author = (entry as { author?: unknown }).author
      if (!author || typeof author !== 'object') return ''
      return cleanText((author as { display_name?: unknown }).display_name)
    })
    .filter(Boolean)
    .slice(0, 50)
}

function openAlexVenue(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const source = (value as { source?: unknown }).source
  if (!source || typeof source !== 'object') return ''
  return cleanText((source as { display_name?: unknown }).display_name)
}

/**
 * Normalize one OpenAlex work. Returns null when no usable DOI is present.
 *
 * Source label note: the contract/UI has no "OpenAlex" option, so works from
 * OpenAlex are labelled `Google Scholar` — the closest source filter the UI
 * exposes for a scholarly-index style result.
 */
export function normalizeOpenAlexWork(work: unknown): Paper | null {
  if (!work || typeof work !== 'object') return null
  const record = work as OpenAlexWork

  const doi = stripDoiUrl(typeof record.doi === 'string' ? record.doi : '')
  if (!doi || !looksLikeDoi(doi)) return null

  const title = cleanText(record.display_name ?? record.title)
  const abstract = reconstructAbstract(record.abstract_inverted_index)
  const venue = openAlexVenue(record.primary_location)
  const oa = record.open_access?.is_oa === true
  const citations =
    typeof record.cited_by_count === 'number' && Number.isFinite(record.cited_by_count)
      ? Math.max(0, Math.trunc(record.cited_by_count))
      : 0

  return {
    id: `oa-${doiKey(doi)}`,
    title,
    authors: openAlexAuthors(record.authorships),
    year: parseYear(record.publication_year),
    journal: venue || 'OpenAlex',
    doi,
    category: guessCategory(title, abstract, venue),
    // See the source-label note above: OpenAlex results surface as the
    // UI-visible "Google Scholar" source.
    sources: ['Google Scholar'],
    openAccess: oa,
    abstract,
    citations,
    publisher: venue || 'OpenAlex',
  }
}

// ---------------------------------------------------------------------------
// Crossref
// ---------------------------------------------------------------------------

/** Minimal shape of a Crossref /works item (only selected fields are used). */
export interface CrossrefItem {
  DOI?: unknown
  title?: unknown
  author?: unknown
  issued?: unknown
  published?: unknown
  'container-title'?: unknown
  publisher?: unknown
  'is-referenced-by-count'?: unknown
  license?: unknown
}

function firstText(value: unknown): string {
  if (typeof value === 'string') return cleanText(value)
  if (Array.isArray(value)) return cleanText(value[0])
  return ''
}

function nonNegativeCount(value: unknown): number {
  const count = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(count) || count <= 0) return 0
  return Math.trunc(count)
}

function datePartsYear(value: unknown): number {
  if (!value || typeof value !== 'object') return 0
  const parts = (value as { 'date-parts'?: unknown })['date-parts']
  if (!Array.isArray(parts) || !Array.isArray(parts[0])) return 0
  const year = parts[0][0]
  return typeof year === 'number' && Number.isFinite(year) ? Math.trunc(year) : 0
}

function crossrefAuthors(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return ''
      const author = entry as { given?: unknown; family?: unknown; name?: unknown }
      const full = [cleanText(author.given), cleanText(author.family)].filter(Boolean).join(' ')
      return full || cleanText(author.name)
    })
    .filter(Boolean)
    .slice(0, 50)
}

function crossrefOpenAccess(value: unknown): boolean {
  if (!Array.isArray(value)) return false
  return value.some((entry) => {
    const url =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object'
          ? String((entry as { URL?: unknown }).URL ?? '')
          : ''
    return /creativecommons/i.test(url)
  })
}

/** Normalize one Crossref work. Returns null when no usable DOI is present. */
export function normalizeCrossrefItem(item: unknown): Paper | null {
  if (!item || typeof item !== 'object') return null
  const record = item as CrossrefItem

  const doi = stripDoiUrl(typeof record.DOI === 'string' ? record.DOI : '')
  if (!looksLikeDoi(doi)) return null

  const title = firstText(record.title)
  const journal = firstText(record['container-title'])
  // Crossref abstracts are optional and may be JATS markup; selected fields do
  // not include them, so the abstract is intentionally left empty.
  const abstract = ''
  const publisher = cleanText(record.publisher)
  const year = datePartsYear(record.issued) || datePartsYear(record.published) || new Date().getFullYear()

  return {
    id: `cr-${doiKey(doi)}`,
    title,
    authors: crossrefAuthors(record.author),
    year,
    journal: journal || publisher || 'Crossref',
    doi,
    category: guessCategory(title, abstract, journal),
    sources: ['Crossref'],
    openAccess: crossrefOpenAccess(record.license),
    abstract,
    citations: nonNegativeCount(record['is-referenced-by-count']),
    publisher: publisher || journal || 'Crossref',
  }
}

// ---------------------------------------------------------------------------
// Europe PMC
// ---------------------------------------------------------------------------

/** Minimal shape of a Europe PMC core search result. */
export interface EuropePmcResult {
  title?: unknown
  authorString?: unknown
  pubYear?: unknown
  doi?: unknown
  journalInfo?: unknown
  abstractText?: unknown
  citedByCount?: unknown
  isOpenAccess?: unknown
}

function europePmcJournal(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const journal = (value as { journal?: unknown }).journal
  if (!journal || typeof journal !== 'object') return ''
  return cleanText((journal as { title?: unknown }).title)
}

/** Normalize one Europe PMC result. Returns null when no usable DOI is present. */
export function normalizeEuropePmcResult(result: unknown): Paper | null {
  if (!result || typeof result !== 'object') return null
  const record = result as EuropePmcResult

  const doi = stripDoiUrl(typeof record.doi === 'string' ? record.doi : '')
  if (!looksLikeDoi(doi)) return null

  const title = cleanText(record.title)
  const abstract = cleanText(record.abstractText)
  const journal = europePmcJournal(record.journalInfo)
  const authors = cleanText(record.authorString)
    .split(/,\s*/)
    .map((author) => author.trim())
    .filter(Boolean)
    .slice(0, 50)
  const openAccess = record.isOpenAccess === 'Y' || record.isOpenAccess === true

  return {
    id: `epmc-${doiKey(doi)}`,
    title,
    authors,
    year: parseYear(record.pubYear),
    journal: journal || 'Europe PMC',
    doi,
    category: guessCategory(title, abstract, journal),
    sources: ['Europe PMC'],
    openAccess,
    abstract,
    citations: nonNegativeCount(record.citedByCount),
    // Europe PMC does not return a publisher field; the journal title is the
    // closest available venue label.
    publisher: journal || 'Europe PMC',
  }
}

// ---------------------------------------------------------------------------
// arXiv
// ---------------------------------------------------------------------------

/** Parsed Atom entry fields handed to the normalizer by the arXiv adapter. */
export interface ArxivEntry {
  title?: unknown
  summary?: unknown
  authors?: unknown
  published?: unknown
  doi?: unknown
  journalRef?: unknown
  id?: unknown
}

function yearFromDate(value: unknown): number {
  if (typeof value !== 'string') return new Date().getFullYear()
  const match = value.match(/\b(?:19|20)\d{2}\b/)
  return match ? parseYear(match[0]) : new Date().getFullYear()
}

/**
 * Normalize one parsed arXiv entry. A missing DOI is synthesized from the
 * entry id as 10.48550/arXiv.<id> so records can be deduplicated with other
 * sources.
 */
export function normalizeArxivEntry(entry: unknown): Paper | null {
  if (!entry || typeof entry !== 'object') return null
  const record = entry as ArxivEntry

  const rawId = typeof record.id === 'string' ? record.id.trim() : ''
  const arxivId = rawId
    .replace(/^https?:\/\/(?:www\.)?arxiv\.org\/abs\//i, '')
    .split(/[?#]/)[0]
    .replace(/v\d+$/i, '')
    .trim()
  const rawDoi = typeof record.doi === 'string' ? stripDoiUrl(record.doi) : ''
  const doi = looksLikeDoi(rawDoi) ? rawDoi : arxivId ? `10.48550/arXiv.${arxivId}` : ''
  if (!looksLikeDoi(doi)) return null

  const title = cleanText(record.title)
  const abstract = cleanText(record.summary)
  const journalRef = cleanText(record.journalRef)

  return {
    id: `arxiv-${doiKey(doi)}`,
    title,
    authors: names(record.authors),
    year: yearFromDate(record.published),
    journal: journalRef || 'arXiv',
    doi,
    category: guessCategory(title, abstract, journalRef),
    sources: ['arXiv'],
    openAccess: true,
    abstract,
    citations: 0,
    publisher: 'arXiv',
  }
}
