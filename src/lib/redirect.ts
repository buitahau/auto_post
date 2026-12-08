export const DEFAULT_REDIRECT = '/posts'

/**
 * Returns `value` only if it is a path on this site, otherwise `/posts`.
 * Browsers read `\` as `/` and drop tabs and newlines, so those are refused.
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_REDIRECT
  const local =
    value.startsWith('/') &&
    !value.startsWith('//') &&
    // eslint-disable-next-line no-control-regex
    !/[\\\x00-\x1f\x7f]/.test(value) &&
    // Returning to the login page after signing in would be a dead end.
    !/^\/login([/?#]|$)/i.test(value)
  return local ? value : DEFAULT_REDIRECT
}

export const loginHref = (from: string) => `/login?redirect=${encodeURIComponent(from)}`
