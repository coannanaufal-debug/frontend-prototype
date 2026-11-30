import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { db } from '../../../server/db'
import { folders } from '../../../server/db/schema'
import {
  getFolderDto,
  getFolderUser,
  listFolders,
  unavailableResponse,
  type FolderDto,
} from '../../../server/auth/folderAccess'

export const config = { runtime: 'nodejs' }

const createFolderSchema = z.object({
  name: z.string().trim().min(1, 'Folder name is required').max(120),
})

type FoldersResponse = { data: FolderDto[] | FolderDto } | { error: string }

export default async function handler(req: NextApiRequest, res: NextApiResponse<FoldersResponse>) {
  const userId = await getFolderUser(req, res)

  if (req.method === 'GET') {
    // No DB / no session: let the UI keep using its local folder state.
    if (!userId) return res.status(200).json({ data: [] })
    try {
      return res.status(200).json({ data: await listFolders(userId) })
    } catch (error) {
      console.error('[jurnal-rak/api/folders] Failed to list folders.', error)
      return res.status(502).json({ error: 'Could not load folders' })
    }
  }

  if (req.method === 'POST') {
    if (!userId) {
      unavailableResponse(res)
      return
    }

    const parsed = createFolderSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'A folder name between 1 and 120 characters is required' })
    }

    if (!db) {
      unavailableResponse(res)
      return
    }

    try {
      const [created] = await db
        .insert(folders)
        .values({ userId, name: parsed.data.name })
        .returning()

      if (!created) return res.status(500).json({ error: 'Could not create folder' })
      return res.status(201).json({ data: await getFolderDto(created) })
    } catch (error) {
      console.error('[jurnal-rak/api/folders] Failed to create folder.', error)
      return res.status(500).json({ error: 'Internal server error' })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).json({ error: 'Method not allowed' })
}
