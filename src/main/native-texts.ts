/**
 * The words outside the page, in the person's language: the error boxes when Kasboek can't start, the
 * titles of file dialogs and the reasons the device prompt (Windows Hello, Touch ID) shows. They live
 * in the `native` section of the language files; anything missing comes from the base language, then English.
 */
import { FALLBACKS, type LanguageCode } from '@shared/languages'
import { native as de } from '../renderer/src/i18n/locales/de.json'
import { native as en } from '../renderer/src/i18n/locales/en.json'
import { native as es } from '../renderer/src/i18n/locales/es.json'
import { native as es419 } from '../renderer/src/i18n/locales/es-419.json'
import { native as fr } from '../renderer/src/i18n/locales/fr.json'
import { native as nl } from '../renderer/src/i18n/locales/nl.json'
import { native as ptBR } from '../renderer/src/i18n/locales/pt-BR.json'
import { native as ptPT } from '../renderer/src/i18n/locales/pt-PT.json'

export type NativeTexts = typeof en
type Section = { [K in keyof NativeTexts]?: NativeTexts[K] extends string ? string : Partial<NativeTexts[K]> }

export const BY_LANGUAGE: Record<LanguageCode, Section> = { en, nl: nl as Section, fr: fr as Section, de: de as Section, es: es as Section, 'es-419': es419 as Section, 'pt-PT': ptPT as Section, 'pt-BR': ptBR as Section }

/** The texts for `language`, every one filled in. */
export function nativeTexts(language: string): NativeTexts {
  const known = language in BY_LANGUAGE ? (language as LanguageCode) : 'en'
  // The base first, so each language replaces it piece by piece.
  const chain: LanguageCode[] = [...new Set<LanguageCode>(['en', ...[...(FALLBACKS[known] ?? [])].reverse(), known])]
  const merged = { ...en, dialog: { ...en.dialog }, device: { ...en.device } }
  for (const l of chain) {
    const s = BY_LANGUAGE[l]
    if (s.startup64) merged.startup64 = s.startup64
    if (s.startFailed) merged.startFailed = s.startFailed
    for (const group of ['dialog', 'device'] as const) {
      for (const [key, text] of Object.entries(s[group] ?? {})) if (text) (merged[group] as Record<string, string>)[key] = text
    }
  }
  return merged
}
