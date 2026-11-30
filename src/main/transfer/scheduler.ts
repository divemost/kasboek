/**
 * When automatic backups happen:
 *   - a few seconds after an important change (import, undo, restore, bulk edits),
 *   - at most once an hour after other changes,
 *   - once a day regardless,
 *   - and right before Kasboek locks or quits, if anything changed since the last backup.
 * Old backups are thinned out by tier (see core/backup-tiers).
 */
import { errorCodeOf } from '@core/errors'
import type { OpName } from '@shared/contract'
import { broadcast, isUnlocked, onLock } from '../session'
import { runAutoBackupIfDue, runAutoBackupSync } from './service'
import { logEvent } from '../applog'

const IMPORTANT = new Set<OpName>(['import.commit', 'import.undo', 'transfer.import', 'transactions.delete', 'budgets.copyPrevious'])
const SOON_MS = 5_000
const HOURLY_MS = 60 * 60_000

let dirty = false
let lastRun = 0
let timer: NodeJS.Timeout | null = null

function report(p: Promise<string | null>): void {
  p.then((file) => {
    if (file) {
      dirty = false
      lastRun = Date.now()
      broadcast({ type: 'backup.completed', file, automatic: true })
    }
  }).catch((err: unknown) => {
    logEvent({ lvl: 'warn', area: 'backup', code: errorCodeOf(err), op: 'backup.run', err })
    broadcast({ type: 'backup.failed', code: errorCodeOf(err) })
  })
}

function schedule(delay: number): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    if (dirty && isUnlocked()) report(runAutoBackupIfDue(0))
  }, delay)
}

/** Called after every successful change to the data. */
export function dataChanged(op: OpName, input: unknown): void {
  dirty = true
  const ids = (input as { ids?: unknown[] } | null)?.ids
  const bulk = op === 'transactions.categorize' && Array.isArray(ids) && ids.length >= 10
  const rules = op === 'rules.create' && (input as { applyToExisting?: boolean } | null)?.applyToExisting !== false
  if (IMPORTANT.has(op) || bulk || rules) schedule(SOON_MS)
  else if (Date.now() - lastRun > HOURLY_MS) schedule(60_000)
}

export function startBackupScheduler(): void {
  // Daily backup, also when nothing changed (checked hourly, and shortly after start/unlock).
  setTimeout(() => report(runAutoBackupIfDue()), 15_000)
  setInterval(() => {
    if (dirty && Date.now() - lastRun > HOURLY_MS) schedule(0)
    else report(runAutoBackupIfDue())
  }, HOURLY_MS)
  // Last chance before the database closes (lock, auto-lock, quit).
  onLock(() => {
    if (!dirty) return
    try {
      if (runAutoBackupSync()) dirty = false
    } catch (err) {
      logEvent({ lvl: 'error', area: 'backup', op: 'backup.before_lock', err })
    }
  })
}

export function unlocked(): void {
  report(runAutoBackupIfDue())
}
