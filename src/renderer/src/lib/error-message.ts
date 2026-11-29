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

/** The text and its code on a second line, for the places that show an error as one piece of text. */
export const withCodeLine = ({ text, code }: { text: string; code: string }): string => `${text}\n${i18n.t('errors.codeLine', { code })}`
