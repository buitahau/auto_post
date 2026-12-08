// Everything else requires the admin session. Think twice before adding to these.

/**
 * Server functions that anonymous callers may run: variable name to source file.
 * Both must match, so a namesake in another file stays protected.
 */
export const PUBLIC_SERVER_FUNCTIONS: Readonly<Record<string, string>> = {
  login: 'src/server/auth/login.ts',
  getSession: 'src/server/auth/get-session.ts',
}

/** Server routes that anonymous callers may request. Matched exactly. */
export const PUBLIC_API_ROUTES: readonly string[] = ['/api/health']
