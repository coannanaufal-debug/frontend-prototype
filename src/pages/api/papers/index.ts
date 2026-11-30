import type { NextApiRequest, NextApiResponse } from 'next'

import {
  AllUpstreamsUnavailableError,
  searchPapers,
  type MockScenario,
} from '../../../server/aggregate'
import {
  papersQuerySchema,
  type ErrorResponse,
  type PaperListResponse,
} from '../../../server/schemas/paper'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PaperListResponse | ErrorResponse>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // The saved collection sends empty strings for unused params; treat those as
  // absent so optional enums do not fail validation.
  const cleaned: Record<string, string | string[] | undefined> = {}
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === 'string' && value.trim() === '') continue
    cleaned[key] = value
  }

  const parsed = papersQuerySchema.safeParse(cleaned)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid query parameters' })
  }

  const header = req.headers['x-mock-scenario']
  const rawScenario = Array.isArray(header) ? header[0] : header
  const scenario: MockScenario =
    rawScenario === 'upstream-down' || rawScenario === 'all-down' ? rawScenario : 'default'

  try {
    const result = await searchPapers(parsed.data, { scenario })
    return res.status(200).json(result)
  } catch (error) {
    if (error instanceof AllUpstreamsUnavailableError) {
      return res.status(502).json({ error: error.message })
    }
    console.error('[jurnal-rak/api/papers] Unexpected aggregation failure.', error)
    return res.status(502).json({ error: 'All upstream sources are unavailable' })
  }
}
