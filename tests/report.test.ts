import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { assistantTools, mcpTools } from '../src/main/assistant/tools'
import { buildIssueUrl, buildLogText, buildReport, ISSUE_URL_MAX, type ReportInput } from '../src/main/report'
import { PUBLIC_OPS } from '../src/shared/contract'
import { codeIn } from '../src/shared/error-codes'
import fixture from '../src/shared/redaction-cases.json'
import i18n from '../src/renderer/src/i18n'

// All data here is invented.
vi.mock('electron', () => ({
  net: { fetch: vi.fn() },
  app: { getPath: () => '', getName: () => 'Kasboek', isPackaged: false },
  BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => undefined },
  dialog: {},
  ipcMain: { handle: vi.fn() },
  shell: {},
  powerMonitor: { on: vi.fn() }
}))
vi.mock('../src/main/tray', () => ({ syncTray: vi.fn() }))
vi.mock('../src/main/splash', () => ({ splashStep: vi.fn() }))
vi.mock('../src/main/session', () => ({ db: vi.fn(), isUnlocked: () => false, whenSessionReady: () => Promise.resolve(), broadcast: vi.fn(), onLock: vi.fn(), status: vi.fn() }))
vi.mock('../src/renderer/src/components/Toast', () => ({ useToast: () => () => undefined }))
vi.mock('../src/renderer/src/components/Update', () => ({ useUpdate: () => null }))
vi.mock('../src/renderer/src/lib/settings', () => ({
  useSettings: () => ({ info: { dataDir: '/data', version: '9.9.9', commit: '' }, prefs: { updateCheck: true }, fmt: {}, updatePrefs: vi.fn() })
}))

const everything = fixture.cases.find((c) => c.name === 'everything together')!
const FORBIDDEN = [...everything.forbidden, 'Heijn', 'bank jan']
const COMMAND_ONLY = ['log.openFolder', 'log.save', 'report.build', 'report.save', 'report.openIssue'] as const

function seed(): string {
  const dir = mkdtempSync(join(tmpdir(), 'kb-report-'))
  mkdirSync(join(dir, 'logs'))
  mkdirSync(join(dir, 'updates'))
  const entries = [
    { t: '2026-11-29T10:00:00.000Z', lvl: 'info', ev: 'start', v: '9.9.9', commit: 'abc1234', os: 'linux 6', arch: 'x64', lang: 'nl' },
    // Written before redaction existed or by a bug: the report must still not show it.
    { t: '2026-11-29T10:01:00.000Z', lvl: 'warn', area: 'ipc', code: 'AUTH-003', id: 'auth.failed', op: 'auth.unlock', msg: everything.input, stack: everything.input, extra: everything.input }
  ]
  writeFileSync(join(dir, 'logs', 'app.log'), entries.map((e) => JSON.stringify(e)).join('\n') + '\n')
  writeFileSync(join(dir, 'startup.log'), `     12 ms  ${everything.input}\n`)
  writeFileSync(join(dir, 'updates', 'helper.log'), `2026-11-29T10:02:00Z ${everything.input}\n`)
  writeFileSync(join(dir, 'updates', 'install.log'), 'INSTALL-LOG-MARKER\n')
  return dir
}

const input = (dir: string, over: Partial<ReportInput> = {}): ReportInput => ({
  dataDir: dir,
  appVersion: '9.9.9',
  commit: 'abc1234',
  platform: 'win32',
  arch: 'arm64',
  osRelease: '10.0.26100',
  language: 'nl',
  settings: { assistant: 'on', provider: 'anthropic', sync: 'webdav', twoFactor: 'off', deviceUnlock: 'off' },
  readFailure: null,
  now: new Date('2026-11-29T12:00:00Z'),
  ...over
})

describe('problem report', () => {
  it('holds the code, version, system and the log, and none of the fixture values', () => {
    const dir = seed()
    const text = buildReport(input(dir, { code: 'AUTH-003', userText: everything.input }))
    expect(text).toContain('AUTH-003')
    expect(text).toContain('Internal code: auth.failed')
    expect(text).toContain('Kasboek 9.9.9 (abc1234)')
    expect(text).toContain('Windows 11')
    expect(text).toContain('Sync: webdav')
    expect(text).toContain('auth.unlock')
    for (const value of FORBIDDEN) expect(text).not.toContain(value)
    expect(text).not.toContain('INSTALL-LOG-MARKER')
  })

  it('the saved log is redacted too and leaves out install.log', () => {
    const text = buildLogText(input(seed()))
    expect(text).toContain('auth.failed')
    for (const value of FORBIDDEN) expect(text).not.toContain(value)
    expect(text).not.toContain('INSTALL-LOG-MARKER')
  })

  it('keeps only the last 200 app log lines in a report', () => {
    const dir = seed()
    const lines = Array.from({ length: 300 }, (_, i) => JSON.stringify({ t: '2026-11-29T10:00:00.000Z', lvl: 'warn', area: 'ipc', op: `op.n${i}` }))
    writeFileSync(join(dir, 'logs', 'app.log'), lines.join('\n') + '\n')
    const text = buildReport(input(dir))
    expect(text).toContain('op.n299')
    expect(text).not.toContain('op.n99"')
  })

  it('the issue address has the code and version, no log lines and none of the fixture values, and stays under the cap', () => {
    const dir = seed()
    for (const userText of [everything.input, 'x'.repeat(2000), 'word '.repeat(400)]) {
      const url = buildIssueUrl(input(dir, { code: 'AUTH-003', userText }))
      expect(url.length).toBeLessThanOrEqual(ISSUE_URL_MAX)
      expect(url.startsWith('https://github.com/divemost/kasboek/issues/new?template=problem-report.yml&')).toBe(true)
      const q = new URL(url).searchParams
      expect(q.get('title')).toBe('AUTH-003 · 9.9.9 · Windows 11 arm64')
      expect(q.get('code')).toBe('AUTH-003')
      expect(q.get('version')).toBe('9.9.9')
      const decoded = decodeURIComponent(url)
      for (const value of [...FORBIDDEN, 'auth.unlock', 'INSTALL-LOG-MARKER', 'xxxx', 'word word']) expect(decoded).not.toContain(value)
      expect(q.has('what')).toBe(false)
    }
  })

  it('shows a log entry\'s fixed fields only when they are plain, and other file names in the data folder as [other file]', () => {
    const dir = seed()
    writeFileSync(join(dir, 'logs', 'app.log'), JSON.stringify({ t: '2026-11-29T10:01:00.000Z', lvl: 'warn', code: 'AUTH-003', id: 'auth.failed', op: 'Jan Jansen NL91ABNA0417164300' }) + '\n')
    mkdirSync(join(dir, 'safety-backups'))
    writeFileSync(join(dir, 'safety-backups', 'bank jan.csv'), '')
    writeFileSync(join(dir, 'safety-backups', 'before-import-2026-05-01_080000.kasboek'), '')
    const text = buildReport(input(dir, { code: 'AUTH-003' }))
    expect(text).toContain('Operation: unknown')
    expect(text).not.toContain('NL91')
    expect(text).toContain('[other file]')
    expect(text).not.toContain('bank jan')
    expect(text).toContain('before-import-2026-05-01_080000.kasboek')
  })

  it('ignores a code that is not a public code', () => {
    expect(buildReport(input(seed(), { code: 'x"; drop' }))).toContain('Code: none')
    expect(codeIn('Something went wrong.\nCode: AUTH-003')).toBe('AUTH-003')
    expect(codeIn('UTF-800 and nothing else')).toBeNull()
  })
})

describe('desktop operations of the log and the report', () => {
  it('are never offered to the assistant or the connected Claude apps, and work while locked', async () => {
    const { allOps } = await import('../src/main/ipc')
    const offered = new Set([...assistantTools(), ...mcpTools()].map((t) => t.op as string))
    for (const op of COMMAND_ONLY) {
      expect(allOps[op]?.assistant).toBe(false)
      expect(offered.has(op)).toBe(false)
      expect(PUBLIC_OPS).toContain(op)
    }
  })
})

describe('Settings → About', () => {
  it('has the Log and Report a problem rows', async () => {
    const page = 'AboutSection'
    const { AboutSection } = (await import(`../src/renderer/src/pages/settings-sections/${page}.tsx`)) as { AboutSection: FunctionComponent }
    await i18n.changeLanguage('en')
    const html = renderToStaticMarkup(createElement(AboutSection))
    for (const label of ['Log', 'Open log folder', 'Save log…', 'Report a problem', 'Create report…']) expect(html).toContain(label)
  })
})
