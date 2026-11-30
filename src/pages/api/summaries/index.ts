import type { NextApiRequest, NextApiResponse } from 'next'

import { findPaperById } from '../../../server/aggregate'
import { getSummaryProvider } from '../../../server/summary/provider'
import {
  summaryRequestSchema,
  summaryResponseSchema,
  type SummaryResponse,
} from '../../../server/schemas/summary'

export const config = { runtime: 'nodejs' }

type SummariesResponse = SummaryResponse | { error: string }

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<SummariesResponse>,
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const parsed = summaryRequestSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Provide either a full paper object or a paperId' })
  }

  let paper
  if ('paper' in parsed.data) {
    paper = parsed.data.paper
  } else {
    try {
      paper = await findPaperById(parsed.data.paperId)
    } catch (error) {
      console.warn('[jurnal-rak/api/summaries] Paper lookup failed.', error)
      return res.status(502).json({ error: 'Could not look up the requested paper' })
    }
    if (!paper) return res.status(404).json({ error: 'Paper not found' })
  }

  try {
    const result = await getSummaryProvider().summarize(paper)
    const validated = summaryResponseSchema.safeParse(result)
    if (!validated.success) {
      return res.status(500).json({ error: 'Summary provider returned an invalid result' })
    }
    return res.status(200).json(validated.data)
  } catch (error) {
    console.error('[jurnal-rak/api/summaries] Failed to produce summary.', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
