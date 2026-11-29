import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_FORMATS } from '@shared/format'
import { authErrorKey, cleanCode, keepsCode, recoveryLinkKey } from '@shared/code-rules'
import i18n from '../src/renderer/src/i18n'

const status = {
  state: 'locked', mode: 'device', twoFactor: true, rememberedUntil: null, device: 'windows-hello', deviceChecking: false,
  throttleSeconds: 0, recovered: false, weakPassword: false, legacyData: false, restoredFrom: null, error: null
}
let current: Record<string, unknown> = status
vi.mock('../src/renderer/src/lib/auth', () => ({ useAuth: () => ({ status: current, set: () => undefined }) }))
vi.mock('../src/renderer/src/lib/settings', () => ({ usePrefsFmt: () => ({ formats: DEFAULT_FORMATS, language: 'en' }) }))
vi.mock('../src/renderer/src/components/Toast', () => ({ useToast: () => () => undefined }))

// The pages are .tsx files: loaded by a computed name so the Node-side type check doesn't pull the DOM types in.
const lockPage = 'Lock'
const uiPage = 'ui'
const partsPage = 'parts'
const { Lock } = (await import(`../src/renderer/src/pages/auth/${lockPage}.tsx`)) as { Lock: FunctionComponent }
const { FormError } = (await import(`../src/renderer/src/components/${uiPage}.tsx`)) as { FormError: FunctionComponent<{ children: string }> }
const { CodeInput } = (await import(`../src/renderer/src/pages/auth/${partsPage}.tsx`)) as { CodeInput: FunctionComponent<Record<string, unknown>> }

const renderLock = (over: Record<string, unknown>): string => {
  current = { ...status, ...over }
  return renderToStaticMarkup(createElement(Lock))
}

describe('code field', () => {
  it('accepts a pasted code with spaces or dashes and keeps at most 6 digits', () => {
    expect(cleanCode('123 456')).toBe('123456')
    expect(cleanCode('123-456')).toBe('123456')
    expect(cleanCode(' 12a3 4567 89')).toBe('123456')
  })

  it('has no length limit that would cut a pasted "123 456" and no placeholder', () => {
    const html = renderToStaticMarkup(createElement(CodeInput, { value: '', onChange: () => undefined }))
    expect(html).not.toContain('maxLength')
    expect(html).not.toContain('maxlength')
    expect(html).not.toContain('placeholder=')
    expect(html).toContain('autoComplete="one-time-code"')
    expect(html).toContain('inputMode="numeric"')
  })
})

describe('error text by screen', () => {
  const fail = 'auth.failed'
  it('tells the password-and-code case from the code-only case', () => {
    expect(authErrorKey(fail, { screen: 'unlock', twoFactor: true })).toBe('auth.wrongPasswordOrCode')
    expect(authErrorKey(fail, { screen: 'unlock', twoFactor: false })).toBe('auth.wrongPassword')
    expect(authErrorKey(fail, { screen: 'unlock', device: true, twoFactor: true })).toBe('auth.wrongCode')
  })
  it('uses the screen for setup, turning off, recovery and import', () => {
    expect(authErrorKey(fail, { screen: 'totp-on' })).toBe('auth.wrongCodeSetup')
    expect(authErrorKey(fail, { screen: 'totp-off' })).toBe('auth.wrongCode')
    expect(authErrorKey(fail, { screen: 'recovery' })).toBe('auth.wrongRecoveryKey')
    expect(authErrorKey('transfer.wrong_credentials', { screen: 'import-recovery' })).toBe('auth.wrongRecoveryKeyFile')
    expect(authErrorKey('transfer.wrong_credentials', { screen: 'import-password' })).toBeNull()
  })
  it('has a text for the missing code and the two device failures', () => {
    expect(authErrorKey('auth.code_required', { screen: 'unlock' })).toBe('auth.codeRequired')
    expect(authErrorKey('auth.device_failed', { screen: 'unlock', device: true })).toBe('auth.deviceFailed')
    expect(authErrorKey('auth.no_device', { screen: 'unlock', device: true })).toBe('auth.deviceMissing')
  })
  it('only uses keys that exist, and names the device in them', () => {
    const keys = ['auth.codeRequired', 'auth.wrongPasswordOrCode', 'auth.wrongCode', 'auth.wrongCodeSetup', 'auth.wrongPassword', 'auth.wrongRecoveryKey', 'auth.wrongRecoveryKeyFile', 'auth.deviceFailed', 'auth.deviceMissing', 'errors.transfer_wrong_credentials', 'errors.transfer_needs_recovery', 'errors.auth_device_failed', 'errors.auth_no_device']
    for (const k of keys) expect(i18n.exists(k), k).toBe(true)
    expect(i18n.t('auth.deviceFailed', { name: 'Touch ID' })).toContain('Touch ID')
    expect(i18n.t('auth.deviceMissing', { name: 'Touch ID' })).toContain('Touch ID')
  })
})

describe('Windows Hello failure', () => {
  it('keeps the typed code only when the device check failed before the code was checked', () => {
    expect(keepsCode('auth.device_failed')).toBe(true)
    expect(keepsCode('auth.no_device')).toBe(true)
    expect(keepsCode('auth.device_busy')).toBe(true)
    expect(keepsCode('auth.failed')).toBe(false)
  })
})

describe('unlock screen', () => {
  it('shows "Can’t use Windows Hello? Use the recovery key" instead of "Forgot password?" in Hello mode', () => {
    expect(recoveryLinkKey(true)).toBe('auth.cantUseDevice')
    expect(recoveryLinkKey(false)).toBe('auth.forgot')
    const html = renderLock({})
    expect(html).toContain('Can’t use Windows Hello? Use the recovery key')
    expect(html).not.toContain('Forgot password?')
    expect(renderLock({ mode: 'password', device: 'none' })).toContain('Forgot password?')
  })

  it('shows the label, the help line and the lost-phone link, in the order help, link, remember', () => {
    const html = renderLock({})
    const at = (s: string): number => html.indexOf(s)
    expect(at('Code from your authenticator app')).toBeGreaterThan(-1)
    expect(html).toContain('aria-describedby')
    expect(at('changes every 30 seconds')).toBeGreaterThan(at('<input'))
    expect(at('Lost your phone? Use the recovery key')).toBeGreaterThan(at('changes every 30 seconds'))
    expect(at('Don’t ask for the code on this computer for 30 days')).toBeGreaterThan(at('Lost your phone?'))
    expect(at('Unlock with Windows Hello')).toBeGreaterThan(at('Don’t ask for the code'))
  })

  it('shows no code field, help or lost-phone link when the computer is remembered', () => {
    const html = renderLock({ rememberedUntil: '2030-01-01T00:00:00.000Z' })
    expect(html).not.toContain('Lost your phone?')
    expect(html).not.toContain('Code from your authenticator app')
  })

  it('announces an error on the recovery screen at once', () => {
    expect(renderToStaticMarkup(createElement(FormError, null, 'That recovery key is not right.'))).toContain('role="alert"')
  })
})
