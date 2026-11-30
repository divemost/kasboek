import { errorKey, errorVars, type ErrorDetails } from '@shared/error-text'
import { publicCode } from '@shared/error-codes'
import i18n, { aiProvider } from '../i18n'

/**
 * An error from the main process in the person's language, with the number they can quote. The text is
 * the one for its code; with none (or for an operation that failed unexpectedly) it is the general
 * "something went wrong". The error's own English message is never shown: it only goes to the log.
 */
export function errorMessage(e: { code: string; details?: ErrorDetails }): { text: string; code: string } {
  const key = errorKey(e.code, e.details)
  const vars = errorVars(aiProvider(), i18n.t('ai.neutralName'), e.details)
  return { text: i18n.exists(key) ? i18n.t(key, vars) : i18n.t('errors.unknown'), code: publicCode(e.code) }
}

/** The update's problem for the person (its text with the values it needs, and the number), or null when there is none. The status's English `error` is for the log only. */
export function updateErrorMessage(status: { errorCode: string | null; errorVars: Record<string, string> | null }): { text: string; code: string } | null {
  if (!status.errorCode) return null
  const key = errorKey(status.errorCode)
  return { text: i18n.exists(key) ? i18n.t(key, status.errorVars ?? {}) : i18n.t('errors.unknown'), code: publicCode(status.errorCode) }
}

/** The text and its code on a second line, for the places that show an error as one piece of text. */
export const withCodeLine = ({ text, code }: { text: string; code: string }): string => `${text}\n${i18n.t('errors.codeLine', { code })}`
