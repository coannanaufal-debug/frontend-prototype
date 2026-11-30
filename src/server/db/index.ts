import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import type { NeonHttpDatabase } from 'drizzle-orm/neon-http'

import * as schema from './schema'

export type PapersDatabase = NeonHttpDatabase<typeof schema>

/**
 * Create the Neon/Postgres client only when a non-empty `DATABASE_URL` exists.
 *
 * Nothing here throws at module import time: a missing or malformed connection
 * string simply yields `null`, and callers fall back to the in-memory cache.
 */
function createDatabase(): PapersDatabase | null {
  const url = process.env.DATABASE_URL

  if (typeof url !== 'string' || url.trim() === '') {
    return null
  }

  try {
    return drizzle(neon(url), { schema })
  } catch (error) {
    console.warn('[jurnal-rak/db] Failed to initialize Neon client; using in-memory cache.', error)
    return null
  }
}

/** Null when the optional database is not configured or could not be created. */
export const db: PapersDatabase | null = createDatabase()

/** Convenience flag for callers that want to branch on DB availability. */
export const isDatabaseConfigured: boolean = db !== null
