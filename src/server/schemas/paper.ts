// Zod schemas for the Jurnal Rak aggregation API contract.
// Mirrors postman/openapi.yaml and the shapes in src/types/index.ts.
// Requires the `zod` package (to be installed by the orchestrator).

import { z } from 'zod'

export const sourceSchema = z.enum([
  'Scopus',
  'Sinta',
  'DOAJ',
  'Google Scholar',
  'Crossref',
  'Europe PMC',
  'arXiv',
])
export const sourceFilterSchema = z.union([sourceSchema, z.literal('all')])
export const categorySchema = z.enum([
  'all',
  'teknik-ti',
  'manajemen',
  'sosial-hi',
  'kesehatan',
])
export const sourceStatusValueSchema = z.enum(['ok', 'degraded', 'down'])

export const paperSchema = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  year: z.number().int(),
  journal: z.string(),
  doi: z.string(),
  category: categorySchema,
  sources: z.array(sourceSchema),
  openAccess: z.boolean(),
  abstract: z.string(),
  citations: z.number().int().nonnegative(),
  publisher: z.string(),
})

export const sourceMetaSchema = z.object({
  id: sourceFilterSchema,
  label: z.string(),
  count: z.number().int().nonnegative(),
})

export const categoryMetaSchema = z.object({
  id: categorySchema,
  label: z.string(),
  count: z.number().int().nonnegative(),
})

export const listMetaSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  // Keyed by Source name; 'degraded' means partial results from that upstream.
  sourceStatus: z.record(z.string(), sourceStatusValueSchema),
  warnings: z.array(z.string()),
})

export const paperListResponseSchema = z.object({
  data: z.array(paperSchema),
  meta: listMetaSchema,
})

export const paperDetailResponseSchema = z.object({
  data: paperSchema,
})

export const sourceListResponseSchema = z.object({
  data: z.array(sourceMetaSchema),
})

export const categoryListResponseSchema = z.object({
  data: z.array(categoryMetaSchema),
})

export const errorResponseSchema = z.object({
  error: z.string(),
})

// GET /api/papers query string: all values arrive as strings from the wire.
export const papersQuerySchema = z.object({
  q: z.string().optional(),
  category: categorySchema.optional(),
  source: sourceFilterSchema.optional(),
  openAccess: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
})

export type Source = z.infer<typeof sourceSchema>
export type Category = z.infer<typeof categorySchema>
export type SourceStatusValue = z.infer<typeof sourceStatusValueSchema>
export type Paper = z.infer<typeof paperSchema>
export type SourceMeta = z.infer<typeof sourceMetaSchema>
export type CategoryMeta = z.infer<typeof categoryMetaSchema>
export type ListMeta = z.infer<typeof listMetaSchema>
export type PaperListResponse = z.infer<typeof paperListResponseSchema>
export type PaperDetailResponse = z.infer<typeof paperDetailResponseSchema>
export type SourceListResponse = z.infer<typeof sourceListResponseSchema>
export type CategoryListResponse = z.infer<typeof categoryListResponseSchema>
export type ErrorResponse = z.infer<typeof errorResponseSchema>
export type PapersQuery = z.infer<typeof papersQuerySchema>
