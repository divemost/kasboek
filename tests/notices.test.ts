import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { openDatabase } from '@core/database'
import { setBudget } from '@core/finance'
import { markWarningsSeen, unseenWarnings } from '@core/notices'
import { coreOps, runOp } from '@core/ops'
import { getSetting, getSettings, updateSettings } from '@core/settings'
import { contract } from '@shared/contract'
import { noticeAction, overviewLabel, pruneSeen, warningSuffix, windowInFront } from '@shared/notices'
import { backupToastWanted } from '@shared/toast-list'
import { assistantTools, compactResult } from '../src/main/assistant/tools'

// All data here is invented.
const TODAY = '2026-11-10'

async function setup() {
  const db = openDatabase(join(mkdtempSync(join(tmpdir(), 'kb-notices-')), 'k.db'), randomBytes(32).toString('hex'))
  const ctx = { db, actor: 'user' as const }
  const op = async (name: Parameters<typeof runOp>[2], input: unknown) => {
    const r = await runOp(coreOps, ctx, name, input)
    if (!r.ok) throw new Error(r.error.message)
    return r.data as any
  }
  const acc = await op('accounts.create', { name: 'Current', bank: 'argenta' })
  const cats = (await op('categories.list', {})) as { id: number; name: string }[]
  const groceries = cats.find((c) => c.name === 'Groceries')!.id
  setBudget(db, { categoryId: groceries, month: '2026-11', amountCents: 10000 })
  const spend = (cents: number) => op('transactions.create', { accountId: acc.id, bookingDate: '2026-11-03', amountCents: -cents, description: 'Shop', categoryId: groceries })
  return { db, spend, groceries }
}

describe('which warnings are new', () => {
  it('keeps seen keys in the encrypted settings and only the ones still current', async () => {
    const { db, spend, groceries } = await setup()
    await spend(8500)
    const near = `budget:2026-11:${groceries}:near`
    expect(unseenWarnings(db, TODAY).map((a) => a.key)).toEqual([near])
    expect(markWarningsSeen(db, [near, 'budget:2026-10:1:near'], TODAY)).toEqual([])
    // Stored in the database, without the key that is not a current warning.
    expect(getSetting(db, 'seenWarnings')).toEqual([near])
    expect(unseenWarnings(db, TODAY)).toEqual([])
    // It gets worse: a new warning (level over) is new again, and the old key is dropped.
    await spend(2000)
    const over = `budget:2026-11:${groceries}:over`
    expect(unseenWarnings(db, TODAY).map((a) => a.key)).toEqual([over])
    expect(getSetting(db, 'seenWarnings')).toEqual([])
  })

  it('forgets seen keys of warnings that have gone', async () => {
    const { db, spend, groceries } = await setup()
    await spend(8500)
    markWarningsSeen(db, [`budget:2026-11:${groceries}:near`], TODAY)
    setBudget(db, { categoryId: groceries, month: '2026-11', amountCents: 100000 })
    expect(unseenWarnings(db, TODAY)).toEqual([])
    expect(getSetting(db, 'seenWarnings')).toEqual([])
  })

  it('shows nothing and sets nothing while the switch is off, and starts on', async () => {
    const { db, spend } = await setup()
    await spend(8500)
    expect(getSettings(db).warningNotices).toBe(true)
    updateSettings(db, { warningNotices: false })
    expect(unseenWarnings(db, TODAY)).toEqual([])
    expect(markWarningsSeen(db, [], TODAY)).toEqual([])
    // With the dot, toast and tray line all fed by these lists, none of them shows. The Overview rows come from alerts.list.
    const rows = await runOp(coreOps, { db, actor: 'user' }, 'alerts.list', {})
    expect(rows.ok && rows.data).toHaveLength(1)
  })

  it('prunes in pure form', () => {
    expect(pruneSeen(['a', 'b', 'a'], ['b', 'c'])).toEqual(['b'])
  })
})

describe('when a warning is shown', () => {
  const base = { enabled: true, count: 1, inFront: true, page: 'budgets', dialogOpen: false }
  it('toasts on another page when the window is in front', () => {
    expect(noticeAction(base)).toBe('toast')
  })
  it('marks seen, without a toast, when the Overview is the page', () => {
    expect(noticeAction({ ...base, page: 'overview' })).toBe('seen')
  })
  it('waits while a dialog is open', () => {
    expect(noticeAction({ ...base, dialogOpen: true })).toBe('none')
  })
  it('waits while the window is minimised, in the tray, behind others (no focus) or not visible', () => {
    expect(noticeAction({ ...base, inFront: windowInFront({ visible: true, focused: false }) })).toBe('none')
    expect(noticeAction({ ...base, inFront: windowInFront({ visible: false, focused: true }) })).toBe('none')
    expect(noticeAction({ ...base, page: 'overview', inFront: false })).toBe('none')
    expect(windowInFront({ visible: true, focused: true })).toBe(true)
  })
  it('does nothing when switched off or when nothing is new', () => {
    expect(noticeAction({ ...base, enabled: false })).toBe('none')
    expect(noticeAction({ ...base, count: 0 })).toBe('none')
  })
})

describe('the Overview item', () => {
  const words = (n: number) => (n === 1 ? '1 new warning' : `${n} new warnings`)
  it('is named with the number of new warnings, the dot itself being hidden from screen readers', () => {
    expect(overviewLabel('Overview', 2, words)).toBe('Overview, 2 new warnings')
    expect(overviewLabel('Overview', 1, words)).toBe('Overview, 1 new warning')
    expect(overviewLabel('Overview', 0, words)).toBe('Overview')
    expect('Overview' + warningSuffix(2, words)).toBe(overviewLabel('Overview', 2, words))
    const app = readFileSync('src/renderer/src/App.tsx', 'utf8')
    expect(app).toMatch(/<span aria-hidden="true" className=\{cx\('size-1\.5 rounded-full/)
    expect(app).toContain('aria-label={label}')
    expect(app).toContain('forced-colors:bg-[CanvasText]')
  })
})

describe('no system notifications', () => {
  it('never imports or builds a Notification in the main process', () => {
    const files: string[] = []
    const scan = (d: string): void => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) scan(p); else if (/\.tsx?$/.test(f)) files.push(p) })
    scan('src/main')
    const offenders = files.filter((f) => /\bNotification\b/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
    expect(offenders).toEqual([])
    expect(files.some((f) => f.endsWith('notify.ts'))).toBe(false)
  })
})

describe('automatic backups', () => {
  it('are announced without a toast; the first one after switching on and "Back up now" keep theirs', async () => {
    expect(backupToastWanted({ automatic: true })).toBe(false)
    expect(backupToastWanted({})).toBe(true)
    vi.resetModules()
    const broadcast = vi.fn()
    vi.doMock('../src/main/session', () => ({ broadcast, isUnlocked: () => true, onLock: vi.fn() }))
    vi.doMock('../src/main/transfer/service', () => ({ runAutoBackupIfDue: () => Promise.resolve('kasboek-backup.kasboek'), runAutoBackupSync: vi.fn() }))
    vi.doMock('../src/main/applog', () => ({ logEvent: vi.fn() }))
    const { unlocked } = await import('../src/main/transfer/scheduler')
    unlocked()
    await vi.waitFor(() => expect(broadcast).toHaveBeenCalled())
    expect(broadcast).toHaveBeenCalledWith({ type: 'backup.completed', file: 'kasboek-backup.kasboek', automatic: true })
    vi.doUnmock('../src/main/session')
    vi.doUnmock('../src/main/transfer/service')
    vi.doUnmock('../src/main/applog')
  })

  it('still toasts a saved backup in the app and keeps the failure toast', () => {
    const app = readFileSync('src/renderer/src/App.tsx', 'utf8')
    expect(app).toContain("e.type === 'backup.completed' && backupToastWanted(e)")
    expect(app).toContain("if (e.type === 'backup.failed') toast(")
  })
})

describe('the setting cannot be changed by the assistant', () => {
  it('is not an operation of the assistant, is not in the tools, and is hidden from its view of the settings', async () => {
    expect(coreOps['settings.update']!.assistant).toBe(false)
    expect(assistantTools().map((t) => t.op)).not.toContain('settings.update')
    expect(assistantTools().map((t) => t.op).filter((o) => o.startsWith('notices.'))).toEqual([])
    // Not even an attempt through settings.update's own input: seenWarnings cannot be set, warningNotices only by the person's page.
    expect(contract['settings.update'].input.safeParse({ seenWarnings: ['x'] }).success).toBe(false)
    const { db } = await setup()
    const shown = JSON.parse(compactResult('settings.get', getSettings(db))) as Record<string, unknown>
    expect(shown).not.toHaveProperty('warningNotices')
    expect(shown).not.toHaveProperty('seenWarnings')
  })
})
