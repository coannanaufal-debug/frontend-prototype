// Shared contracts for upstream adapters. Adapters never throw: they return a
// result with an explicit status so one failing source cannot break aggregation.

import type { Category, Paper, SourceStatusValue } from '../schemas/paper'

export interface AdapterQuery {
  /** Free-text search term supplied by the caller. */
  q?: string
  /** Category hint. Upstreams generally cannot map to Jurnal Rak's taxonomy,
   * so the definitive category filtering happens in aggregate.ts. */
  category?: Category
  /** When true, only open-access papers should be requested where supported. */
  openAccess?: boolean
  /** Exact DOI lookup used by the detail route. */
  doi?: string
}

export interface AdapterResult {
  papers: Paper[]
  status: SourceStatusValue
  /** Human-readable explanation for a degraded/down status. */
  warning?: string
}

export type Adapter = (query: AdapterQuery) => Promise<AdapterResult>
