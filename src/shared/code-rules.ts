/** Rules for the 2FA code field and for which text an authentication error gets on which screen. */

export const CODE_LENGTH = 6

/** What a typed or pasted code becomes: digits only (so "123 456" and "123-456" work), at most 6. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, CODE_LENGTH)
}

/** Where a failed attempt happened. The main process answers `auth.failed` for several different cases; the screen knows which. */
export type AuthScreen = 'unlock' | 'recovery' | 'totp-on' | 'totp-off' | 'import-password' | 'import-recovery'

export interface AuthErrorContext {
  screen: AuthScreen
  /** Unlocking with Windows Hello or Touch ID: there is no password. */
  device?: boolean
  twoFactor?: boolean
}

/** The translation key for an error on this screen, or null when the error has no screen-specific text. */
export function authErrorKey(code: string, ctx: AuthErrorContext): string | null {
  switch (code) {
    case 'auth.code_required':
      return 'auth.codeRequired'
    case 'auth.device_failed':
      return 'auth.deviceFailed'
    case 'auth.no_device':
      return 'auth.deviceMissing'
    case 'transfer.wrong_credentials':
      return ctx.screen === 'import-recovery' ? 'auth.wrongRecoveryKeyFile' : null
    case 'auth.failed':
      switch (ctx.screen) {
        case 'unlock':
          return ctx.device ? 'auth.wrongCode' : ctx.twoFactor ? 'auth.wrongPasswordOrCode' : 'auth.wrongPassword'
        case 'recovery':
          return 'auth.wrongRecoveryKey'
        case 'totp-on':
          return 'auth.wrongCodeSetup'
        case 'totp-off':
          return 'auth.wrongCode'
        default:
          return null
      }
    default:
      return null
  }
}

/** After this error the typed code was never checked, so it stays in the field. */
export function keepsCode(code: string): boolean {
  return code === 'auth.device_failed' || code === 'auth.no_device' || code === 'auth.code_required' || code.startsWith('auth.device_')
}

/** The link under the unlock form that leads to the recovery key: there is no password to forget when Hello unlocks. */
export const recoveryLinkKey = (device: boolean): string => (device ? 'auth.cantUseDevice' : 'auth.forgot')
