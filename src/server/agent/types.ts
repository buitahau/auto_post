import type { ErrorCode } from '../../shared/error-messages'

export type GenerateOptions = {
  /** 1 for the first run, then higher for each retry or regenerate. */
  attempt: number
}

export type GenerateResult =
  | {
      ok: true
      text: string
      durationMs: number
      model: string
      promptVersion: string
    }
  | { ok: false; code: ErrorCode; message: string; resetAt?: string }

export type Runner = (topic: string, options: GenerateOptions) => Promise<GenerateResult>
