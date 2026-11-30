import { jsonb, pgTable, text, timestamp, uuid, index, primaryKey } from 'drizzle-orm/pg-core'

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

/**
 * Account used by the credentials provider. Passwords are stored only as
 * bcrypt hashes; the database remains optional for the local prototype.
 */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

/** A user-owned reading folder. All folder queries are scoped by `userId`. */
export const folders = pgTable(
  'folders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('folders_user_id_idx').on(table.userId)],
)

/**
 * Join table between folders and saved papers. A paper is identified by the
 * id used by the app (`paperId`); `doi` is populated when the id is a DOI or a
 * DOI-like value so callers can reconcile saved papers across sources.
 */
export const folderPapers = pgTable(
  'folder_papers',
  {
    folderId: uuid('folder_id')
      .notNull()
      .references(() => folders.id, { onDelete: 'cascade' }),
    paperId: text('paper_id').notNull(),
    doi: text('doi'),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.folderId, table.paperId] })],
)

export type PaperCacheRow = typeof papersCache.$inferSelect
export type NewPaperCacheRow = typeof papersCache.$inferInsert
export type UserRow = typeof users.$inferSelect
export type NewUserRow = typeof users.$inferInsert
export type FolderRow = typeof folders.$inferSelect
export type NewFolderRow = typeof folders.$inferInsert
export type FolderPaperRow = typeof folderPapers.$inferSelect
export type NewFolderPaperRow = typeof folderPapers.$inferInsert
