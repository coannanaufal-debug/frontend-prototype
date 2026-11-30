import type { NextApiRequest, NextApiResponse } from 'next'

import { getMetadataPapers } from '../../../server/aggregate'
import { CATEGORIES } from '../../../data/mockPapers'
import type {
  CategoryListResponse,
  CategoryMeta,
  ErrorResponse,
} from '../../../server/schemas/paper'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<CategoryListResponse | ErrorResponse>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const papers = await getMetadataPapers()
    const data: CategoryMeta[] = CATEGORIES.map((category) => ({
      id: category.id,
      label: category.label,
      count:
        category.id === 'all'
          ? papers.length
          : papers.filter((paper) => paper.category === category.id).length,
    }))

    return res.status(200).json({ data })
  } catch (error) {
    console.error('[jurnal-rak/api/categories] Failed to build category metadata.', error)
    return res.status(502).json({ error: 'All upstream sources are unavailable' })
  }
}
