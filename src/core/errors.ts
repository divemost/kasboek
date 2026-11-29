import type { ErrorDetails } from '@shared/error-text'

/** The code to show for a failure: its own when it is an AppError, else the one for an unexpected failure. */
export const errorCodeOf = (err: unknown): string => (err instanceof AppError ? err.code : 'op.failed')

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    /** Structured facts about the failure, for a text in the person's language. */
    public readonly details?: ErrorDetails
  ) {
    super(message)
    this.name = 'AppError'
  }
}

/**
 * A model's answer was cut off by its output limit. `answered` is false when nothing but reasoning
 * came out, which means the reasoning used up the whole budget (a smaller part would not help).
 */
export class TruncatedError extends AppError {
  constructor(
    message: string,
    public readonly answered: boolean
  ) {
    super('assistant.too_long', message)
    this.name = 'TruncatedError'
  }
}
