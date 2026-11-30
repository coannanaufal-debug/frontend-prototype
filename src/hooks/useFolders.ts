// src/hooks/useFolders.ts — server-backed folders with a local-first fallback.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'

import { MOCK_FOLDERS } from '../data/mockFolders'
import type { ReadingFolder } from '../types'

export interface UseFoldersResult {
  folders: ReadingFolder[]
  createFolder: (name: string) => void
  addPaperToFolder: (folderId: string, paperId: string) => void
  removePaperFromFolder: (folderId: string, paperId: string) => void
}

function isFolder(value: unknown): value is ReadingFolder {
  if (!value || typeof value !== 'object') return false
  const folder = value as Partial<ReadingFolder>
  return (
    typeof folder.id === 'string' &&
    typeof folder.name === 'string' &&
    Array.isArray(folder.paperIds) &&
    folder.paperIds.every((id) => typeof id === 'string') &&
    typeof folder.createdAt === 'string'
  )
}

function isFolderList(value: unknown): value is ReadingFolder[] {
  return Array.isArray(value) && value.every(isFolder)
}

function mergePaperIds(...lists: string[][]): string[] {
  return Array.from(new Set(lists.flat()))
}

/**
 * Starts from the bundled folders, then adopts server data once the user is
 * authenticated and GET /api/folders succeeds. A missing session, a 501, or
 * any other failure leaves the local state untouched. Every mutation updates
 * local state immediately and attempts the matching API call in the
 * background; failures never propagate to callers.
 */
export function useFolders(): UseFoldersResult {
  const { status } = useSession()
  const [folders, setFolders] = useState<ReadingFolder[]>(MOCK_FOLDERS)
  const serverAvailable = useRef(false)

  useEffect(() => {
    let active = true
    serverAvailable.current = false

    if (status !== 'authenticated') return () => { active = false }

    fetch('/api/folders', { headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (response.status === 501 || !response.ok) {
          throw new Error('Folder persistence unavailable')
        }
        const body: unknown = await response.json()
        const data = (body as { data?: unknown } | null)?.data
        if (!isFolderList(data)) throw new Error('Unexpected folders payload')
        return data
      })
      .then((data) => {
        if (!active) return
        serverAvailable.current = true
        setFolders(data)
      })
      .catch(() => {
        if (active) serverAvailable.current = false
      })

    return () => { active = false }
  }, [status])

  /** Returns the server folder when available, otherwise undefined. Never throws. */
  const request = useCallback(
    async (url: string, options?: RequestInit): Promise<ReadingFolder | undefined> => {
      if (!serverAvailable.current) return undefined
      try {
        const headers = new Headers(options?.headers)
        headers.set('Accept', 'application/json')
        const response = await fetch(url, { ...options, headers })
        if (response.status === 501 || !response.ok) return undefined
        const body: unknown = await response.json()
        const data = (body as { data?: unknown } | null)?.data
        return isFolder(data) ? data : undefined
      } catch {
        return undefined
      }
    },
    []
  )

  const createFolder = useCallback(
    (name: string) => {
      const trimmed = name.trim()
      if (!trimmed) return

      const optimistic: ReadingFolder = {
        id: `f${Date.now()}`,
        name: trimmed,
        paperIds: [],
        createdAt: new Date().toISOString().split('T')[0],
      }
      setFolders((prev) => [...prev, optimistic])

      void request('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      }).then((created) => {
        if (!created) return
        // Adopt the server id, keeping any papers added while the request ran.
        setFolders((prev) =>
          prev.map((folder) =>
            folder.id === optimistic.id
              ? { ...created, paperIds: mergePaperIds(created.paperIds, folder.paperIds) }
              : folder
          )
        )
      })
    },
    [request]
  )

  const addPaperToFolder = useCallback(
    (folderId: string, paperId: string) => {
      setFolders((prev) =>
        prev.map((folder) =>
          folder.id === folderId && !folder.paperIds.includes(paperId)
            ? { ...folder, paperIds: [...folder.paperIds, paperId] }
            : folder
        )
      )

      void request(`/api/folders/${encodeURIComponent(folderId)}/papers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paperId }),
      })
    },
    [request]
  )

  const removePaperFromFolder = useCallback(
    (folderId: string, paperId: string) => {
      setFolders((prev) =>
        prev.map((folder) =>
          folder.id === folderId
            ? { ...folder, paperIds: folder.paperIds.filter((id) => id !== paperId) }
            : folder
        )
      )

      void request(`/api/folders/${encodeURIComponent(folderId)}/papers`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paperId }),
      })
    },
    [request]
  )

  return { folders, createFolder, addPaperToFolder, removePaperFromFolder }
}
