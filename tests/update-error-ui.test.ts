import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { UpdateStatus } from '@shared/types'
import i18n from '../src/renderer/src/i18n'

// The component is a .tsx file: loaded by a computed name so the Node-side type check doesn't pull the page's DOM types in.
const file = 'Update'
const { UpdateError } = (await import(`../src/renderer/src/components/${file}.tsx`)) as { UpdateError: FunctionComponent<{ status: Partial<UpdateStatus> }> }
const html = (status: Partial<UpdateStatus>): string => renderToStaticMarkup(createElement(UpdateError, { status }))

describe('what the update screen shows of a problem', () => {
  it('shows the text for the code, with its values, and the number, never the English message', () => {
    const out = html({ error: 'The update to 0.12.0 didn’t install. Try again, or install it from the release page.', errorCode: 'update.msi_busy', errorVars: { version: '0.12.0', exitCode: '1618' } })
    expect(out).toContain('Another installation was running, so the update to 0.12.0 was not installed.')
    expect(out).toContain('Code: UPD-019')
    expect(out).not.toContain('didn’t install')
  })

  it('fills in the exit code of Windows Installer', () => {
    expect(html({ errorCode: 'update.msi_failed', errorVars: { version: '0.12.0', exitCode: '1603' } })).toContain('Windows Installer code 1603')
  })

  it('offers the log folder only when the update left one', () => {
    const base = { errorCode: 'update.helper_exited', errorVars: {} }
    expect(html({ ...base, logDir: '/data/updates' })).toContain(i18n.t('settings.openLogFolder'))
    expect(html({ ...base, logDir: null })).not.toContain(i18n.t('settings.openLogFolder'))
  })

  it('shows nothing without a problem, and the general text for a code with no text', () => {
    expect(html({ errorCode: null, error: null })).toBe('')
    const unknown = html({ errorCode: 'update.nothing_here', errorVars: null })
    expect(unknown).toContain('Something went wrong')
    expect(unknown).toContain('Code: GEN-000')
  })
})
