import NextAuth, { type NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'

import { credentialsSchema } from '../../../server/auth/schemas'
import { db } from '../../../server/db'
import { users } from '../../../server/db/schema'

/**
 * Clearly-labelled development fallback. NextAuth requires a secret to sign
 * and encrypt JWTs; without one, sign-in throws at request time. Local preview
 * works out of the box with this value, but PRODUCTION MUST SET
 * `NEXTAUTH_SECRET` to a long random value (the fallback is public and unsafe).
 */
const DEV_ONLY_SECRET = 'jurnal-rak-local-development-only-change-me-in-production'

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Email and password',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw)
        if (!parsed.success || !db) {
          return null
        }

        const email = parsed.data.email.toLowerCase()
        try {
          const [user] = await db
            .select()
            .from(users)
            .where(eq(users.email, email))
            .limit(1)

          if (!user) return null

          const passwordMatches = await bcrypt.compare(parsed.data.password, user.passwordHash)
          if (!passwordMatches) return null

          return {
            id: user.id,
            email: user.email,
            name: user.email.split('@')[0],
          }
        } catch (error) {
          console.warn('[jurnal-rak/auth] Credential check failed.', error)
          return null
        }
      },
    }),
  ],
  session: { strategy: 'jwt' },
  secret: process.env.NEXTAUTH_SECRET ?? DEV_ONLY_SECRET,
  callbacks: {
    async jwt({ token, user }) {
      // `user` is present only on the first sign-in; persist the id in the JWT.
      if (user?.id) token.id = user.id
      return token
    },
    async session({ session, token }) {
      if (token.id) session.user.id = token.id
      return session
    },
  },
}

export default NextAuth(authOptions)
