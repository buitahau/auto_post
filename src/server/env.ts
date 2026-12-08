import { z } from 'zod'

const booleanFlag = z
  .enum(['true', 'false', ''], { error: 'must be "true" or "false"' })
  .optional()
  .transform((value) => value === 'true')

// Later tasks add their variables here and to .env.example.
export const envSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    DATABASE_URL: z
      .string({ error: 'is required' })
      .trim()
      .min(1, { error: 'is required' }),
    ENABLE_TEST_HOOKS: booleanFlag,
  })
  .superRefine((env, ctx) => {
    if (env.ENABLE_TEST_HOOKS && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['ENABLE_TEST_HOOKS'],
        message: 'must not be enabled when NODE_ENV=production',
      })
    }
  })

export type Env = z.infer<typeof envSchema>

/** Validates the environment. The error names variables, never their values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source)
  if (result.success) return result.data
  const problems = result.error.issues.map(
    (issue) => `${issue.path.join('.')} ${issue.message}`,
  )
  throw new Error(`Invalid environment: ${problems.join('; ')}`)
}
