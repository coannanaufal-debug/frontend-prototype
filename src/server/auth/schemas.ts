import { z } from 'zod'

/** Shared input validation for the credentials provider and registration. */
export const credentialsSchema = z.object({
  email: z.string().trim().min(1).email('A valid email address is required'),
  password: z.string().min(1, 'Password is required'),
})

/** Registration is stricter than sign-in: require a usable password. */
export const registerSchema = z.object({
  email: z.string().trim().min(1).email('A valid email address is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(200, 'Password is too long'),
})

export type CredentialsInput = z.infer<typeof credentialsSchema>
export type RegisterInput = z.infer<typeof registerSchema>
