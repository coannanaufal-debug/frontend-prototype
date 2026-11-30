import { z } from 'zod'

import { paperSchema } from './paper'

/** The four sections rendered by the AI summary drawer. */
export const summaryFieldsSchema = z.object({
  background: z.string(),
  method: z.string(),
  results: z.string(),
  keywords: z.array(z.string()),
})

/**
 * POST /api/summaries accepts either a full paper object or an id that can be
 * resolved through the aggregate/cached paper lookup.
 */
export const summaryRequestSchema = z.union([
  z.object({ paper: paperSchema }),
  z.object({ paperId: z.string().trim().min(1) }),
])

export const summaryResponseSchema = summaryFieldsSchema.extend({
  provider: z.enum(['mock', 'openai', 'anthropic', 'gemini']),
  warning: z.string().optional(),
})

export type SummaryFields = z.infer<typeof summaryFieldsSchema>
export type SummaryRequest = z.infer<typeof summaryRequestSchema>
export type SummaryResponse = z.infer<typeof summaryResponseSchema>
