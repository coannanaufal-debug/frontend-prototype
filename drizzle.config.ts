import { defineConfig } from 'drizzle-kit'

// `DATABASE_URL` is optional. Falling back to an empty string keeps this config
// importable during builds and for drizzle-kit commands that only need schemas.
export default defineConfig({
  schema: './src/server/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
})
