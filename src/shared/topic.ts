// Topic rules, shared by the form and the server function.
import { countChars } from './text-length'

export const TOPIC_MIN_CHARS = 3
export const TOPIC_MAX_CHARS = 1000

export type TopicResult = { ok: true; topic: string } | { ok: false; error: string }

/** Trims the topic and checks its length in code points. */
export function validateTopic(value: unknown): TopicResult {
  const topic = typeof value === 'string' ? value.trim() : ''
  const length = countChars(topic)
  if (length < TOPIC_MIN_CHARS) {
    return { ok: false, error: `Topic must be at least ${TOPIC_MIN_CHARS} characters` }
  }
  if (length > TOPIC_MAX_CHARS) {
    return { ok: false, error: `Topic must be ${TOPIC_MAX_CHARS} characters or fewer` }
  }
  return { ok: true, topic }
}
