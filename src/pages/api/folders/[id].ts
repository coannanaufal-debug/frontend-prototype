import type { NextApiRequest, NextApiResponse } from 'next'
import { eq } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../../../server/db'
import { folders } from '../../../server/db/schema'
import {
  findOwnedFolder,
  getFolderDto,
  getFolderUser,
  unavailableResponse,
  type FolderDto,
} from '../../../server/auth/folderAccess'

export const config = { runtime: 'nodejs' }

const folderIdSchema = z.string().uuid()
const updateFolderSchema = z.object({
  name: z.string().trim().min(1, 'Folder name is required').max(120),
})

type FolderMutationResponse = { data: FolderDto | { id: string } } | { error: string }

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<FolderMutationResponse>,
) {
  if (req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'PATCH, DELETE')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const rawId = req.query.id
  const id = Array.isArray(rawId) ? rawId[0] : rawId
  const idResult = folderIdSchema.safeParse(id)
  if (!idResult.success) {
    return res.status(400).json({ error: 'A valid folder id is required' })
  }

  const userId = await getFolderUser(req, res)
  if (!userId || !db) {
    unavailableResponse(res)
    return
  }

  try {
    const folder = await findOwnedFolder(userId, idResult.data)
    if (!folder) return res.status(404).json({ error: 'Folder not found' })

    if (req.method === 'DELETE') {
      await db.delete(folders).where(eq(folders.id, folder.id))
      return res.status(200).json({ data: { id: folder.id } })
    }

    const parsed = updateFolderSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'A folder name between 1 and 120 characters is required' })
    }

    const [updated] = await db
      .update(folders)
      .set({ name: parsed.data.name })
      .where(eq(folders.id, folder.id))
      .returning()

    if (!updated) return res.status(404).json({ error: 'Folder not found' })
    return res.status(200).json({ data: await getFolderDto(updated) })
  } catch (error) {
    console.error('[jurnal-rak/api/folders/[id]] Folder mutation failed.', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
