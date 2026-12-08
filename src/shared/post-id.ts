const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** False for anything that can't be a post id, so it never reaches the database. */
export const isPostId = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value)
