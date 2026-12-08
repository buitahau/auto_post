// Maps what the Claude Code CLI printed to a text or an error code.
import { ERROR_MESSAGES, type ErrorCode } from '../../shared/error-messages'
import { countChars } from '../../shared/text-length'

/** Facebook's post limit; longer output is unusable. */
export const MAX_OUTPUT_CHARS = 63_206

// CLI wording can change between versions, so every match string lives here.
// "Not logged in · Please run /login" is recorded from 2.1.332; the others are
// the documented messages for a bad or expired login.
const NOT_AUTHENTICATED =
  /not logged in|please run \/login|authentication_error|invalid api key|oauth token (?:has )?(?:expired|been revoked)/i
// Documented forms: "Claude AI usage limit reached|<epoch seconds>",
// "You've hit your session limit · resets 3pm", "5-hour limit reached ∙ resets 3am".
const USAGE_LIMIT =
  /usage limit reached|you['’]ve (?:hit|reached) your [\w -]*limit|limit reached\W+resets/i
const RESET_EPOCH = /\|(\d{10})\b/
// Stops at the CLI's "·" separator and is capped, so trailing text is left out.
const RESET_TEXT = /\bresets?(?: at)? +([^\n"·∙]{1,40})/i

/** The `--output-format json` result object; every field is checked before use. */
export type CliResult = {
  type?: unknown
  is_error?: unknown
  api_error_status?: unknown
  result?: unknown
  modelUsage?: unknown
}

export type CliFailure = {
  ok: false
  code: ErrorCode
  message: string
  resetAt?: string
}

export const failure = (code: ErrorCode, resetAt?: string): CliFailure => ({
  ok: false,
  code,
  message: ERROR_MESSAGES[code],
  ...(resetAt && { resetAt }),
})

/** Finds the result object, skipping warnings printed around it. */
export function parseCliResult(stdout: string): CliResult | undefined {
  for (const candidate of [stdout, ...stdout.split('\n').reverse()]) {
    try {
      const value: unknown = JSON.parse(candidate)
      if (typeof value === 'object' && value !== null) {
        const parsed = value as CliResult
        if (parsed.type === 'result') return parsed
      }
    } catch {
      // Not JSON; try the next candidate.
    }
  }
  return undefined
}

function resetTime(detail: string): string | undefined {
  const epoch = RESET_EPOCH.exec(detail)?.[1]
  if (epoch) return new Date(Number(epoch) * 1000).toISOString()
  return RESET_TEXT.exec(detail)?.[1]?.trim()
}

function classifyError(detail: string, apiStatus?: unknown): CliFailure {
  if (USAGE_LIMIT.test(detail) || apiStatus === 429) {
    return failure('usage_limit', resetTime(detail))
  }
  if (NOT_AUTHENTICATED.test(detail) || apiStatus === 401) {
    return failure('not_authenticated')
  }
  return failure('unknown')
}

/** The text a failed run is classified on. Never the generated post. */
export function errorDetail(parsed: CliResult | undefined, stderr: string): string {
  return parsed?.is_error && typeof parsed.result === 'string' ? parsed.result : stderr
}

/** `exitCode` is null when the process was ended by a signal. */
export function mapCliOutput(output: {
  parsed: CliResult | undefined
  stdout: string
  stderr: string
  exitCode: number | null
}): { ok: true; text: string } | CliFailure {
  const { parsed, stdout, stderr, exitCode } = output

  if (!parsed) {
    if (exitCode === 0) return failure('invalid_output')
    return classifyError(`${stdout}\n${stderr}`)
  }
  // The CLI can exit 0 and still report an error.
  if (parsed.is_error) {
    return classifyError(errorDetail(parsed, stderr), parsed.api_error_status)
  }
  if (exitCode !== 0) return classifyError(errorDetail(parsed, stderr))

  const text = typeof parsed.result === 'string' ? parsed.result.trim() : ''
  if (!text || countChars(text) > MAX_OUTPUT_CHARS) return failure('invalid_output')
  return { ok: true, text }
}
