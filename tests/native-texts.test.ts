import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LANGUAGE_CODES } from '@shared/languages'
import { BY_LANGUAGE, nativeTexts } from '../src/main/native-texts'

const read = (p: string): string => readFileSync(p, 'utf8')

describe('texts outside the page', () => {
  it('has every text, filled in, for every language', () => {
    for (const code of LANGUAGE_CODES) {
      const t = nativeTexts(code)
      for (const text of [t.startup64, t.startFailed, ...Object.values(t.dialog), ...Object.values(t.device)]) expect(text.trim(), code).not.toBe('')
    }
  })

  it('falls back to the base language, then to English', () => {
    expect(nativeTexts('xx')).toEqual(nativeTexts('en'))
    expect(nativeTexts('')).toEqual(nativeTexts('en'))
    expect(nativeTexts('es-419')).toEqual({ ...nativeTexts('es'), ...BY_LANGUAGE['es-419'] })
  })

  it('uses the language of the person once it is translated', () => {
    const saved = BY_LANGUAGE.nl
    BY_LANGUAGE.nl = { startup64: 'NL64', dialog: { saveLog: 'NL-LOG' } }
    try {
      const t = nativeTexts('nl')
      expect(t.startup64).toBe('NL64')
      expect(t.dialog.saveLog).toBe('NL-LOG')
      expect(t.dialog.saveReport).toBe(nativeTexts('en').dialog.saveReport)
    } finally {
      BY_LANGUAGE.nl = saved
    }
  })

  it('has no English left in the dialogs and boxes of the main process', () => {
    // Error boxes, dialog titles and the reasons of the device prompt are written as texts, never inline.
    const inline = /showErrorBox\(\s*'[^']*',\s*(?:'|`(?!\$\{))|\btitle: '|requireDevice\(\s*'|choosePlace\(\s*'/
    const offenders = ['src/main/index.ts', 'src/main/ipc.ts', 'src/main/session.ts', 'src/main/sync/service.ts']
      .flatMap((f) => read(f).split('\n').map((line, i) => ({ f, line, n: i + 1 })))
      .filter(({ line }) => inline.test(line))
      .map(({ f, n }) => `${f}:${n}`)
    expect(offenders).toEqual([])
  })
})
