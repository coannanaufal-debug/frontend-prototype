import { inArray, sql } from 'drizzle-orm'

import { db } from '../db'
import { papersCache } from '../db/schema'
import type { Paper } from '../../types'

interface MemoryEntry {
  payload: unknown
  fetchedAt: number
}

/**
 * Process-local fallback cache used when no database is configured or when a
 * database operation fails. Entries expire after the requested TTL.
 */
const memoryCache = new Map<string, MemoryEntry>()

/**
 * Optional-database design
 *
 * Jurnal Rak works out of the box with zero configuration: the papers cache
 * lives in this module-level Map. If a `DATABASE_URL` is provided, the very
 * same API transparently persists to (and reads from) the `papers_cache`
 * Postgres/Neon table instead. Any database error is logged as a warning and
 * degraded to the in-memory behavior, so cache access never throws and can be
 * imported safely during `next build` (no top-level await, no env checks that
 * throw at import time).
 */

/** Lowercase a DOI and remove a leading https/http doi.org resolver prefix. */
export function normalizeDoi(doi: string): string {
  return doi.trim().toLowerCase().replace(/^https?:\/\/(?:www\.)?doi\.org\//, '')
}

/**
 * Read cached paper payloads. Results are keyed by the DOI strings passed in
 * (normalized internally for lookup), so callers can round-trip their inputs.
 * Entries older than `maxAgeMs` are ignored.
 */
export async function getCachedPapers(
  dois: string[],
  maxAgeMs: number = 3_600_000,
): Promise<Map<string, unknown>> {
  const result = new Map<string, unknown>()

  if (dois.length === 0) return result

  const requested = dois.map((doi) => ({ original: doi, key: normalizeDoi(doi) }))
  const keys = Array.from(new Set(requested.map(({ key }) => key).filter(Boolean)))

  const fromDatabase = new Map<string, unknown>()

  if (db && keys.length > 0) {
    try {
      const cutoff = new Date(Date.now() - maxAgeMs)
      const rows = await db
        .select({
          doi: papersCache.doi,
          payload: papersCache.payload,
          fetchedAt: papersCache.fetchedAt,
        })
        .from(papersCache)
        .where(inArray(papersCache.doi, keys))

      for (const row of rows) {
        if (row.fetchedAt instanceof Date && row.fetchedAt.getTime() < cutoff.getTime()) {
          // Expired database row: do not serve it.
          continue
        }
        fromDatabase.set(row.doi.toLowerCase(), row.payload)
      }
    } catch (error) {
      console.warn('[jurnal-rak/cache] Database read failed; falling back to in-memory cache.', error)
    }
  }

  const now = Date.now()

  for (const { original, key } of requested) {
    if (!key) continue

    if (fromDatabase.has(key)) {
      result.set(original, fromDatabase.get(key))
      continue
    }

    const entry = memoryCache.get(key)
    if (!entry) continue

    if (now - entry.fetchedAt > maxAgeMs) {
      memoryCache.delete(key)
      continue
    }

    result.set(original, entry.payload)
  }

  return result
}

/**
 * Write paper payloads to the cache. DOIs are normalized before use. Database
 * writes upsert on the DOI primary key and refresh `fetched_at`.
 */
export async function setCachedPapers(
  entries: Array<{ doi: string; payload: unknown }>,
): Promise<void> {
  if (entries.length === 0) return

  const normalized = new Map<string, unknown>()
  for (const { doi, payload } of entries) {
    const key = normalizeDoi(doi)
    if (key) normalized.set(key, payload)
  }
  if (normalized.size === 0) return

  if (db) {
    try {
      await db
        .insert(papersCache)
        .values(
          Array.from(normalized, ([doi, payload]) => ({
            doi,
            payload: payload as Paper,
            fetchedAt: new Date(),
          })),
        )
        .onConflictDoUpdate({
          target: papersCache.doi,
          set: {
            payload: sql`excluded.payload`,
            fetchedAt: new Date(),
          },
        })
      return
    } catch (error) {
      console.warn('[jurnal-rak/cache] Database write failed; falling back to in-memory cache.', error)
    }
  }

  const now = Date.now()
  for (const [doi, payload] of normalized) {
    memoryCache.set(doi, { payload, fetchedAt: now })
  }
}
