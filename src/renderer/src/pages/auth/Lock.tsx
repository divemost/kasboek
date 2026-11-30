import { Lock as LockIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { keepsCode, recoveryLinkKey, type AuthErrorContext } from '@shared/code-rules'
import { Button, Field, FormError, Input, PasswordInput } from '../../components/ui'
import { ApiError, call } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { formatDate } from '../../lib/format'
import { usePrefsFmt } from '../../lib/settings'
import { useToast } from '../../components/Toast'
import { AuthCard, AuthLayout } from './AuthLayout'
import { ImportFlow } from './ImportFlow'
import { OpenFailureView } from './OpenFailure'
import { authErrText, CodeInput, DeviceIcon, errText, useDeviceName } from './parts'

type View = 'unlock' | 'recovery' | 'erase' | 'import'

export function Lock() {
  const fmt = usePrefsFmt()
  const { t } = useTranslation()
  const toast = useToast()
  const { status, set } = useAuth()
  const deviceName = useDeviceName(status.device)
  const [view, setView] = useState<View>('unlock')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [remember, setRemember] = useState(false)
  const [recoveryKey, setRecoveryKey] = useState('')
  const [erase, setErase] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)

  const form = useRef<HTMLFormElement>(null)
  // Where focus goes once the failed attempt is over: back to the Hello button, or to the first field.
  const refocus = useRef<'button' | 'first' | null>(null)
  useEffect(() => {
    if (busy || !refocus.current) return
    const root = form.current
    const target = refocus.current === 'button' ? 'button[type=submit]' : 'input:not([type=checkbox]), button[type=submit]'
    refocus.current = null
    root?.querySelector<HTMLElement>(target)?.focus()
  }, [busy])

  const device = status.mode === 'device'
  // A remembered computer skips the code; the real check happens in the main process.
  const needCode = status.twoFactor && !status.rememberedUntil

  const run = (p: Promise<Parameters<typeof set>[0]>, screen: AuthErrorContext['screen'] = 'unlock'): void => {
    setBusy(true)
    setError(null)
    p.then(set)
      .catch((e) => {
        setError(authErrText(e, { screen, device, twoFactor: status.twoFactor }, deviceName))
        // Windows Hello failed before the code was checked: it stays. Otherwise start over with the first field.
        const unchecked = e instanceof ApiError && keepsCode(e.code)
        if (!unchecked) {
          setPassword('')
          setCode('')
        }
        refocus.current = unchecked ? 'button' : 'first'
      })
      .finally(() => setBusy(false))
  }

  const openRecovery = (): void => {
    setError(null)
    setView('recovery')
  }

  if (status.error) {
    if (view === 'import') {
      return (
        <AuthLayout>
          <AuthCard title={t('auth.open.importTitle')} body={t('auth.open.importBody')}>
            <ImportFlow onCancel={() => setView('unlock')} onDone={set} />
          </AuthCard>
        </AuthLayout>
      )
    }
    return (
      <AuthLayout>
        <OpenFailureView
          error={status.error}
          more={more}
          onToggleMore={() => setMore((m) => !m)}
          onRetry={() => run(call('auth.retry'))}
          onImport={() => setView('import')}
          onShowFolder={() => void call('auth.showDataFolder').then((r) => r.ok || toast(t('auth.open.folderFailed'), 'error'), (e) => toast(errText(e), 'error'))}
          onCopy={() =>
            void call('auth.diagnostics')
              .then(({ text }) => navigator.clipboard.writeText(text))
              .then(
                () => toast(t('auth.open.copied')),
                () => toast(t('auth.copyFailed'), 'error')
              )
          }
          erase={<EraseForm value={erase} onChange={setErase} onConfirm={() => run(call('auth.erase', { confirm: 'ERASE' }))} busy={busy} />}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      {view === 'unlock' && (
        <AuthCard title={t('auth.unlockTitle')} body={device ? t('auth.unlockDeviceBody', { name: deviceName }) : undefined}>
          {status.restoredFrom && (
            <p className="mb-4 text-[13px] text-warning" role="status">
              {t('auth.restoredBackup', { date: formatDate(status.restoredFrom, fmt) })}
            </p>
          )}
          <form
            ref={form}
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              const second = needCode ? { code, remember } : {}
              run(call('auth.unlock', device ? second : { password, ...second }))
            }}
          >
            {!device && (
              <Field label={t('auth.password')}>
                {(id) => <PasswordInput id={id} autoFocus autoComplete="current-password" aria-invalid={error ? true : undefined} aria-describedby={error ? 'unlock-error' : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />}
              </Field>
            )}
            {needCode && (
              <>
                <Field label={t('auth.code')} hint={t('auth.codeHint')}>{(id) => <CodeInput id={id} value={code} onChange={setCode} autoFocus={device} errorId={error ? 'unlock-error' : undefined} />}</Field>
                <button type="button" className="-mt-2 self-start text-[13px] text-muted underline hover:text-text" onClick={() => openRecovery()}>
                  {t('auth.codeLost')}
                </button>
                <label className="-mt-2 flex items-center gap-2 text-[13px] text-muted">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  {t('auth.rememberComputer')}
                </label>
              </>
            )}
            {status.twoFactor && status.rememberedUntil && <p className="text-xs text-muted">{t('auth.rememberedNote', { date: formatDate(status.rememberedUntil, fmt) })}</p>}
            {error && <FormError id="unlock-error">{error}</FormError>}
            {status.throttleSeconds > 0 && !error && <p className="text-[13px] text-warning">{t('auth.throttled', { s: status.throttleSeconds })}</p>}
            <Button
              type="submit"
              variant="primary"
              icon={device ? <DeviceIcon kind={status.device} /> : <LockIcon size={14} />}
              disabled={busy || (!device && !password) || (needCode && code.length !== 6)}
            >
              {busy ? t('auth.working') : device ? t('auth.unlockWith', { name: deviceName }) : t('auth.unlock')}
            </Button>
          </form>
          <div className="mt-5 flex justify-between text-[13px]">
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => openRecovery()}>
              {t(recoveryLinkKey(device), { name: deviceName })}
            </button>
            <button type="button" className="text-muted hover:text-negative" onClick={() => setView('erase')}>
              {t('auth.eraseLink')}
            </button>
          </div>
        </AuthCard>
      )}

      {view === 'recovery' && (
        <AuthCard title={t('auth.recoveryUnlockTitle')} body={t('auth.recoveryUnlockBody')}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              run(call('auth.unlockRecovery', { recoveryKey }), 'recovery')
            }}
          >
            <Field label={t('auth.recoveryKey')}>
              {(id) => <Input id={id} autoFocus aria-invalid={error ? true : undefined} aria-describedby={error ? 'recovery-error' : undefined} value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-…" className="num font-mono" />}
            </Field>
            {error && <FormError id="recovery-error">{error}</FormError>}
            <div className="flex justify-end gap-2">
              <Button onClick={() => setView('unlock')}>{t('auth.back')}</Button>
              <Button type="submit" variant="primary" disabled={busy || recoveryKey.length < 32}>
                {t('auth.unlock')}
              </Button>
            </div>
          </form>
        </AuthCard>
      )}

      {view === 'erase' && (
        <AuthCard title={t('auth.eraseTitle')} body={t('auth.eraseBody')}>
          <EraseForm value={erase} onChange={setErase} onConfirm={() => run(call('auth.erase', { confirm: 'ERASE' }))} busy={busy} />
          <Button className="mt-2 w-full" onClick={() => setView('unlock')}>
            {t('auth.back')}
          </Button>
        </AuthCard>
      )}
    </AuthLayout>
  )
}

function EraseForm({ value, onChange, onConfirm, busy }: { value: string; onChange: (v: string) => void; onConfirm: () => void; busy: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="mt-4 flex flex-col gap-3">
      <Field label={t('auth.eraseType')}>{(id) => <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={t('auth.eraseWord')} />}</Field>
      <Button variant="danger" disabled={value.trim().toUpperCase() !== t('auth.eraseWord').toUpperCase() || busy} onClick={onConfirm}>
        {t('auth.eraseConfirm')}
      </Button>
    </div>
  )
}
