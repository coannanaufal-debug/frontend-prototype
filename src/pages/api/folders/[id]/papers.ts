import type { NextApiRequest, NextApiResponse } from 'next'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../../../../server/db'
import { folderPapers } from '../../../../server/db/schema'
import {
  findOwnedFolder,
  getFolderDto,
  getFolderUser,
  unavailableResponse,
  type FolderDto,
} from '../../../../server/auth/folderAccess'

export const config = { runtime: 'nodejs' }

const folderIdSchema = z.string().uuid()
const paperIdSchema = z.string().trim().min(1).max(300)

type PaperMutationResponse = { data: FolderDto } | { error: string }

/** Keep a normalized DOI alongside the app-level paper id when available. */
function doiFromPaperId(paperId: string): string | null {
  const normalized = paperId
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '')

  return /^10\.\d{4,9}\/\S+$/.test(normalized) ? normalized : null
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PaperMutationResponse>,
) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const rawId = req.query.id
  const id = Array.isArray(rawId) ? rawId[0] : rawId
  const folderId = folderIdSchema.safeParse(id)
  if (!folderId.success) {
    return res.status(400).json({ error: 'A valid folder id is required' })
  }

  const rawPaperId = req.body?.paperId ?? req.query.paperId
  const paperId = Array.isArray(rawPaperId) ? rawPaperId[0] : rawPaperId
  const parsedPaperId = paperIdSchema.safeParse(paperId)
  if (!parsedPaperId.success) {
    return res.status(400).json({ error: 'A paperId is required' })
  }

  const userId = await getFolderUser(req, res)
  if (!userId || !db) {
    unavailableResponse(res)
    return
  }

  try {
    const folder = await findOwnedFolder(userId, folderId.data)
    if (!folder) return res.status(404).json({ error: 'Folder not found' })

    const key = { folderId: folder.id, paperId: parsedPaperId.data }

    if (req.method === 'POST') {
      await db
        .insert(folderPapers)
        .values({ ...key, doi: doiFromPaperId(parsedPaperId.data) })
        .onConflictDoNothing({ target: [folderPapers.folderId, folderPapers.paperId] })
    } else {
      await db.delete(folderPapers).where(and(eq(folderPapers.folderId, key.folderId), eq(folderPapers.paperId, key.paperId)))
    }

    return res.status(200).json({ data: await getFolderDto(folder) })
  } catch (error) {
    console.error('[jurnal-rak/api/folders/[id]/papers] Failed to update saved papers.', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
