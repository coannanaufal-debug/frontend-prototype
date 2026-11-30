import type { DefaultSession } from 'next-auth'

/**
 * Keep the augmentation inside the owned `src/server/auth` scope. tsconfig
 * includes all declaration files, so this applies globally.
 */
declare module 'next-auth' {
  interface Session {
    user: {
      /** Database id of the signed-in user, copied from the JWT by the session callback. */
      id: string
    } & DefaultSession['user']
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
  }
}
