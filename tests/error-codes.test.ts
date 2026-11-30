import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import registry from '@shared/error-codes.json'
import { REGISTERED_CODES, UNREGISTERED_CODE, isAiOnly, publicCode } from '@shared/error-codes'
import { PROVIDER_FAILURE_KINDS, errorKey } from '@shared/error-text'

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [p] : []
  })
const read = (p: string): string => readFileSync(p, 'utf8')
const CODE = '[a-z]+\\.[a-z0-9_]+'
const all = (re: RegExp, text: string): string[] => [...text.matchAll(re)].map((m) => m[1]!)

/** Every code the main process can raise, found in the source: AppError(…), result objects, the Windows Hello table, the PDF reader's codes. */
function raisedCodes(): Set<string> {
  const found = new Set<string>()
  for (const file of [...sources('src/main'), ...sources('src/core'), ...sources('src/shared')]) {
    const text = read(file)
    all(new RegExp(`new (?:AppError|AccountReadError)\\(\\s*'(${CODE})'`, 'g'), text).forEach((c) => found.add(c))
    all(new RegExp(`\\bcode: '(${CODE})'`, 'g'), text).forEach((c) => found.add(c))
  }
  all(new RegExp(`\\['(${CODE})',`, 'g'), read('src/main/security/device-auth.ts')).forEach((c) => found.add(c))
  const readerCodes = /READER_ERROR_CODES = \[([^\]]*)\]/.exec(read('src/main/pdf/protocol.ts'))![1]!
  all(new RegExp(`'(${CODE})'`, 'g'), readerCodes).forEach((c) => found.add(c))
  return found
}

describe('the error code registry', () => {
  it('has a number for every code the source raises', () => {
    const missing = [...raisedCodes()].filter((c) => !REGISTERED_CODES.includes(c))
    expect(missing, 'add these to src/shared/error-codes.json (new number, never reuse one)').toEqual([])
  })

  it('finds the codes it should (so the scan itself is not empty)', () => {
    const found = raisedCodes()
    for (const c of ['auth.failed', 'sync.not_group', 'sync.other_group', 'auth.device_busy', 'import.pdf_password', 'auth.other_device', 'op.failed']) expect(found.has(c), c).toBe(true)
  })

  it('has no number for a code nothing raises', () => {
    const found = raisedCodes()
    expect(REGISTERED_CODES.filter((c) => !found.has(c))).toEqual([])
  })

  it('numbers every code once, as AREA-NNN', () => {
    const numbers = REGISTERED_CODES.map((c) => publicCode(c))
    for (const n of numbers) expect(n).toMatch(/^[A-Z]+-\d{3}$/)
    expect(new Set(numbers).size).toBe(numbers.length)
    expect(numbers).not.toContain(UNREGISTERED_CODE)
  })

  it('numbers an area from 001 without gaps, except numbers Finora (the master registry) uses for itself', () => {
    const finoraOnly: Record<string, number[]> = { UPD: [10, 11] }
    const byArea = new Map<string, number[]>()
    for (const c of REGISTERED_CODES) {
      const [area, n] = publicCode(c).split('-') as [string, string]
      byArea.set(area, [...(byArea.get(area) ?? []), Number(n)])
    }
    for (const [area, ns] of byArea) {
      const reserved = finoraOnly[area] ?? []
      expect([...ns, ...reserved].sort((a, b) => a - b), area).toEqual([...ns, ...reserved].map((_, i) => i + 1))
    }
  })

  it('keeps GEN-000 for unregistered codes and GEN-001 for an operation that failed', () => {
    expect(publicCode('op.failed')).toBe('GEN-001')
    expect(publicCode('nothing.registered')).toBe('GEN-000')
    expect(publicCode('toString')).toBe('GEN-000')
    expect(UNREGISTERED_CODE).toBe('GEN-000')
  })

  it('lists AI-only codes that are registered', () => {
    expect(registry.aiOnly.length).toBeGreaterThan(0)
    for (const c of registry.aiOnly) {
      expect(REGISTERED_CODES).toContain(c)
      expect(isAiOnly(c)).toBe(true)
    }
    expect(isAiOnly('auth.failed')).toBe(false)
  })
})

describe('the texts for error codes', () => {
  const en = (JSON.parse(read('src/renderer/src/i18n/locales/en.json')) as { errors: Record<string, string> }).errors
  const needed = REGISTERED_CODES.filter((c) => !isAiOnly(c)).flatMap((c) => (c === 'assistant.failed' ? PROVIDER_FAILURE_KINDS.map((kind) => errorKey(c, { kind, status: 0, message: '' })) : [errorKey(c)]))

  it('has an English text for every code a person can see', () => {
    expect(needed.filter((k) => !(k.replace(/^errors\./, '') in en))).toEqual([])
  })

  it('has the general text and the code line', () => {
    expect(en['unknown']).toBeTruthy()
    expect(en['codeLine']).toBe('Code: {{code}}')
    expect(en['op_failed']).toBeTruthy()
  })

  it('never names the app', () => {
    // Older texts that still do; reword them (and their translations) rather than adding to this list.
    const legacy = new Set(['errors.auth_device_unprotected', 'errors.auth_restore_blocked', 'errors.auth_erase_failed', 'errors.auth_device_unavailable', 'errors.import_xml_dtd'])
    expect(needed.filter((k) => !legacy.has(k) && /Kasboek/i.test(en[k.replace(/^errors\./, '')]!))).toEqual([])
  })
})

describe('what screens show of an error', () => {
  it('never shows an error’s own message: only its text and code', () => {
    // lib/api.ts and the toast carry a message without showing an error's; "Details" on the screen for data that can't be opened is the technical text for support, under a plain explanation.
    const allowed = new Set(['lib/api.ts', 'components/Toast.tsx', 'pages/auth/OpenFailure.tsx'].map((f) => join('src/renderer/src', f)))
    const offenders = sources('src/renderer/src')
      .filter((f) => !allowed.has(f))
      .filter((f) => /\.message\b/.test(read(f)))
    expect(offenders).toEqual([])
  })
})
