import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

import type { Paper } from '../../types'

/**
 * Drizzle definition of the optional server-side papers cache table.
 *
 * The database is entirely optional: when `DATABASE_URL` is not configured the
 * cache layer transparently falls back to an in-memory map. This schema is only
 * used when a real Postgres/Neon connection is available.
 */
export const papersCache = pgTable('papers_cache', {
  /** Normalized DOI (lowercase, without a leading https://doi.org/). */
  doi: text('doi').primaryKey(),
  /** The cached, Paper-like payload. */
  payload: jsonb('payload').$type<Paper>().notNull(),
  /** When the row was written; used to enforce the cache TTL. */
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull(),
})

/** Alias kept for callers that prefer the snake_case table name. */
export const papers_cache = papersCache

export type PaperCacheRow = typeof papersCache.$inferSelect
export type NewPaperCacheRow = typeof papersCache.$inferInsert
