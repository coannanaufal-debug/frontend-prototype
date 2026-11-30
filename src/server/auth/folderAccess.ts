import type { NextApiRequest, NextApiResponse } from 'next'
import { and, asc, eq, inArray } from 'drizzle-orm'

import { db } from '../db'
import { folders, folderPapers, type FolderRow } from '../db/schema'
import { getApiSession } from './session'

/** Shape returned to the UI, matching `ReadingFolder` in src/types/index.ts. */
export interface FolderDto {
  id: string
  name: string
  paperIds: string[]
  createdAt: string
}

/**
 * Resolve the caller for a folder API request. `null` means either the
 * optional database is unconfigured or there is no valid session; callers use
 * that to return 501 on writes and an empty list on reads.
 */
export async function getFolderUser(
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<string | null> {
  if (!db) return null
  const session = await getApiSession(req, res)
  return session?.id ?? null
}

/** Return only folders owned by `userId`, each with its saved paper ids. */
export async function listFolders(userId: string): Promise<FolderDto[]> {
  if (!db) return []

  const rows = await db
    .select()
    .from(folders)
    .where(eq(folders.userId, userId))
    .orderBy(asc(folders.createdAt))

  if (rows.length === 0) return []

  const links = await db
    .select({ folderId: folderPapers.folderId, paperId: folderPapers.paperId })
    .from(folderPapers)
    .where(
      inArray(
        folderPapers.folderId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(folderPapers.addedAt))

  const byFolder = new Map<string, string[]>()
  for (const link of links) {
    const current = byFolder.get(link.folderId) ?? []
    current.push(link.paperId)
    byFolder.set(link.folderId, current)
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    paperIds: byFolder.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
  }))
}

/** Fetch a folder only when it belongs to the signed-in user. */
export async function findOwnedFolder(userId: string, folderId: string): Promise<FolderRow | null> {
  if (!db) return null

  const [row] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.userId, userId)))
    .limit(1)

  return row ?? null
}

/** Build the DTO for a single folder (including its ordered paper ids). */
export async function getFolderDto(row: FolderRow): Promise<FolderDto> {
  const all = await listFolders(row.userId)
  return all.find((folder) => folder.id === row.id) ?? {
    id: row.id,
    name: row.name,
    paperIds: [],
    createdAt: row.createdAt.toISOString(),
  }
}

export function unavailableResponse(res: NextApiResponse): void {
  res.status(501).json({
    error: 'Folder persistence is unavailable: configure DATABASE_URL and sign in to use this endpoint',
  })
}
