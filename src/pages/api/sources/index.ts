import type { NextApiRequest, NextApiResponse } from 'next'

import { getMetadataPapers } from '../../../server/aggregate'
import { SOURCES } from '../../../data/mockPapers'
import type { ErrorResponse, SourceListResponse, SourceMeta } from '../../../server/schemas/paper'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<SourceListResponse | ErrorResponse>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const papers = await getMetadataPapers()
    const data: SourceMeta[] = SOURCES.map(({ id, label }) => {
      const count =
        id === 'all'
          ? papers.length
          : papers.filter((paper) => paper.sources.includes(id)).length
      return { id, label, count }
    })

    return res.status(200).json({ data })
  } catch (error) {
    console.error('[jurnal-rak/api/sources] Failed to build source metadata.', error)
    return res.status(502).json({ error: 'All upstream sources are unavailable' })
  }
}
