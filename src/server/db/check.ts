import { neon } from '@neondatabase/serverless'

const TIMEOUT_MS = 15_000

export type Query = (text: string) => Promise<unknown>
export type Connect = (databaseUrl: string) => Query
export type DatabaseCheck = { ok: true } | { ok: false; error: string }

const connectNeon: Connect = (databaseUrl) => {
  const sql = neon(databaseUrl)
  return (text) =>
    sql.query(text, [], { fetchOptions: { signal: AbortSignal.timeout(TIMEOUT_MS) } })
}

/** Runs `select 1`. The error text never contains the connection string. */
export async function checkDatabase(
  databaseUrl: string,
  connect: Connect = connectNeon,
): Promise<DatabaseCheck> {
  try {
    await connect(databaseUrl)('select 1')
    return { ok: true }
  } catch (error) {
    return { ok: false, error: redact(error, databaseUrl) }
  }
}

function redact(error: unknown, databaseUrl: string): string {
  let message = error instanceof Error ? error.message : String(error)
  const secrets = [databaseUrl]
  try {
    const { password, host } = new URL(databaseUrl)
    secrets.push(password, decodeURIComponent(password), host)
  } catch {
    // Not a parseable URL: redacting the whole string above is enough.
  }
  for (const secret of secrets) {
    if (secret) message = message.replaceAll(secret, '[redacted]')
  }
  return message.replace(/postgres(ql)?:\/\/\S+/gi, '[redacted]')
}
