import type { NextApiRequest, NextApiResponse } from 'next'

import {
  AllUpstreamsUnavailableError,
  findPaperById,
} from '../../../server/aggregate'
import {
  paperDetailResponseSchema,
  type ErrorResponse,
  type PaperDetailResponse,
} from '../../../server/schemas/paper'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PaperDetailResponse | ErrorResponse>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const rawId = req.query.id
  const id = Array.isArray(rawId) ? rawId[0] : rawId
  if (!id) {
    return res.status(400).json({ error: 'Paper id is required' })
  }

  try {
    const paper = await findPaperById(id)
    if (!paper) {
      return res.status(404).json({ error: 'Paper not found' })
    }

    // Validate against the contract before sending (cache payloads may be old).
    const parsed = paperDetailResponseSchema.safeParse({ data: paper })
    if (!parsed.success) {
      return res.status(404).json({ error: 'Paper not found' })
    }
    return res.status(200).json(parsed.data)
  } catch (error) {
    if (error instanceof AllUpstreamsUnavailableError) {
      return res.status(502).json({ error: error.message })
    }
    console.error('[jurnal-rak/api/papers/[id]] Unexpected lookup failure.', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
