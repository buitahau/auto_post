// Human-readable text for post error codes, shared by server and client. Codes
// are unique across generation and publishing.
export const ERROR_MESSAGES = {
  cli_not_found: 'Claude CLI is not installed on the server.',
  not_authenticated:
    "Claude CLI is not logged in on the server. Log in as the app's OS user and retry.",
  usage_limit: 'Claude usage limit reached. Try again later.',
  timeout: 'Generation took too long and was stopped.',
  invalid_output: 'Claude returned an unusable result.',
  unknown: 'Generation failed.',
} as const

export type ErrorCode = keyof typeof ERROR_MESSAGES
