import registry from './error-codes.json'

/** The code shown for an error that has no number of its own (a code nobody registered). */
export const UNREGISTERED_CODE = 'GEN-000'

const { aiOnly, ...numbers } = registry as { aiOnly: string[] } & Record<string, string | string[]>
const NUMBERS = numbers as Record<string, string>
const AI_ONLY = new Set(aiOnly)

/** The internal error codes that have a public number. */
export const REGISTERED_CODES: readonly string[] = Object.keys(NUMBERS)

/** The number a person can quote for an error (AREA-NNN); it is never part of the data the operations exchange. */
export const publicCode = (code: string): string => (Object.hasOwn(NUMBERS, code) ? NUMBERS[code]! : UNREGISTERED_CODE)

/** True for a code only the assistant (or an outside tool) sees, so it needs no text in the person's language. */
export const isAiOnly = (code: string): boolean => AI_ONLY.has(code)

const PUBLIC_CODES = new Set([...Object.values(NUMBERS), UNREGISTERED_CODE])

/** The first public error code (AREA-NNN) written in a text, or null: how a screen finds the code line of an error it shows. */
export function codeIn(text: string): string | null {
  for (const match of text.matchAll(/\b[A-Z]{2,4}-\d{3}\b/g)) if (PUBLIC_CODES.has(match[0])) return match[0]
  return null
}
