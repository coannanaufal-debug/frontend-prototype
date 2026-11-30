import type { NextApiRequest, NextApiResponse } from 'next'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'

import { registerSchema } from '../../server/auth/schemas'
import { db } from '../../server/db'
import { users } from '../../server/db/schema'

interface CreatedUser {
  id: string
  email: string
}

export type RegisterResponse = { data: CreatedUser } | { error: string }

const BCRYPT_ROUNDS = 10

export default async function handler(req: NextApiRequest, res: NextApiResponse<RegisterResponse>) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // The prototype runs without a database; registration is server-only and
  // degrades to 501 so callers can fall back to the local demo experience.
  if (!db) {
    return res
      .status(501)
      .json({ error: 'Registration is unavailable because DATABASE_URL is not configured' })
  }

  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'A valid email and a password of at least 8 characters are required' })
  }

  const email = parsed.data.email.toLowerCase()

  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1)

    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' })
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, BCRYPT_ROUNDS)
    const [created] = await db
      .insert(users)
      .values({ email, passwordHash })
      .returning({ id: users.id, email: users.email })

    if (!created) {
      return res.status(500).json({ error: 'Could not create the account' })
    }

    return res.status(201).json({ data: created })
  } catch (error) {
    // Handle a concurrent insert racing the uniqueness check above.
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists' })
    }
    console.error('[jurnal-rak/api/register] Failed to create account.', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
