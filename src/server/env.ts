import { z } from 'zod'
import { isPasswordHash } from './auth/password'

const required = () =>
  z.string({ error: 'is required' }).trim().min(1, { error: 'is required' })

const booleanFlag = z
  .enum(['true', 'false', ''], { error: 'must be "true" or "false"' })
  .optional()
  .transform((value) => value === 'true')

const milliseconds = (fallback: number) =>
  z
    .string()
    .regex(/^\d*$/, { error: 'must be a whole number of milliseconds' })
    .optional()
    .transform((value) => (value ? Number(value) : fallback))

// Later tasks add their variables here and to .env.example.
export const envSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    DATABASE_URL: required(),
    ENABLE_TEST_HOOKS: booleanFlag,
    TRUST_PROXY: booleanFlag,
    ADMIN_USERNAME: required(),
    ADMIN_PASSWORD_HASH: required().refine((value) => !value || isPasswordHash(value), {
      error: 'must be a value from "npm run hash-password"',
    }),
    SESSION_SECRET: required().refine((value) => !value || value.length >= 32, {
      error: 'must be at least 32 characters',
    }),
    CLAUDE_RUNNER: z
      .enum(['cli', 'fake', ''], { error: 'must be "cli" or "fake"' })
      .optional()
      .transform((value) => value || 'cli'),
    FAKE_RUNNER_DELAY_MS: milliseconds(300),
    CLAUDE_BIN: z
      .string()
      .optional()
      .transform((value) => value?.trim() || 'claude'),
    CLAUDE_MODEL: z
      .string()
      .optional()
      .transform((value) => value?.trim() || undefined),
    // setTimeout fires at once above 2^31-1, so both ends are bounded.
    CLAUDE_TIMEOUT_MS: milliseconds(180_000).refine(
      (value) => value > 0 && value <= 2_147_483_647,
      { error: 'must be between 1 and 2147483647 milliseconds' },
    ),
  })
  .superRefine((env, ctx) => {
    if (env.ENABLE_TEST_HOOKS && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['ENABLE_TEST_HOOKS'],
        message: 'must not be enabled when NODE_ENV=production',
      })
    }
    if (env.CLAUDE_RUNNER === 'fake' && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['CLAUDE_RUNNER'],
        message: 'must not be "fake" when NODE_ENV=production',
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
