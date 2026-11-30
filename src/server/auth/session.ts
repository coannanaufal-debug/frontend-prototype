import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'

import { authOptions } from '../../pages/api/auth/[...nextauth]'

export interface ApiSessionUser {
  id: string
  email: string | null
}

/**
 * Read the NextAuth JWT session from an API route. The optional req/res pair is
 * forwarded so cookie parsing works in the pages router; when omitted,
 * `getServerSession(authOptions)` is used.
 *
 * This never throws: an absent/invalid session becomes `null`, which lets the
 * folder routes return 501 for writes and an empty list for reads instead of
 * breaking the local, database-free prototype.
 */
export async function getApiSession(
  req?: NextApiRequest,
  res?: NextApiResponse,
): Promise<ApiSessionUser | null> {
  try {
    const session =
      req && res
        ? await getServerSession(req, res, authOptions)
        : await getServerSession(authOptions)

    const id = session?.user?.id
    if (!id) return null

    return { id, email: session.user.email ?? null }
  } catch (error) {
    console.warn('[jurnal-rak/auth] Unable to read session; treating request as unauthenticated.', error)
    return null
  }
}

/** Convenience wrapper for callers that only need the user id. */
export async function getApiUserId(req?: NextApiRequest, res?: NextApiResponse): Promise<string | null> {
  return (await getApiSession(req, res))?.id ?? null
}
