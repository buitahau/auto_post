// Human-readable text for post error codes, shared by server and client. Codes
// are unique across generation and publishing.
export type ErrorCode =
  | 'cli_not_found'
  | 'not_authenticated'
  | 'usage_limit'
  | 'timeout'
  | 'invalid_output'
  | 'unknown'
  | 'generation_interrupted'

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  cli_not_found: 'Claude CLI is not installed on the server.',
  not_authenticated:
    "Claude CLI is not logged in on the server. Log in as the app's OS user and retry.",
  usage_limit: 'Claude usage limit reached. Try again later.',
  timeout: 'Generation took too long and was stopped.',
  invalid_output: 'Claude returned an unusable result.',
  unknown: 'Generation failed.',
  generation_interrupted: 'Generation was interrupted (for example by a server restart).',
}

export const RETRY_FAILED_MESSAGE = 'Could not retry. Please try again.'

const ISO_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}).*Z$/

/**
 * The message for a code, plus the reset time when the CLI reported one: either
 * an ISO timestamp or the CLI's own wording, such as "3pm".
 */
export function errorMessageFor(code: ErrorCode, resetAt?: string): string {
  if (!resetAt) return ERROR_MESSAGES[code]
  const time = resetAt.replace(ISO_TIME, '$1 $2 UTC')
  return `${ERROR_MESSAGES[code]} Reset time: ${time}`
}
