/**
 * New warnings: the ones in core/alerts that the person has not seen yet. The seen keys are in the encrypted
 * settings (they show which budget is over), and only keys that are still current are kept.
 */
import { pruneSeen } from '@shared/notices'
import type { Alert } from '@shared/types'
import { listAlerts } from './alerts'
import type { Db } from './database'
import { getSetting, updateSettings } from './settings'

/** Warnings not seen yet; none while the switch is off. Forgets seen keys of warnings that have gone. */
export function unseenWarnings(db: Db, today?: string): Alert[] {
  if (!getSetting(db, 'warningNotices')) return []
  const alerts = listAlerts(db, today)
  const seen = getSetting(db, 'seenWarnings')
  const kept = pruneSeen(seen, alerts.map((a) => a.key))
  if (kept.length !== seen.length) updateSettings(db, { seenWarnings: kept })
  return alerts.filter((a) => !kept.includes(a.key))
}

/** Marks these warnings (those still current) as seen; returns what is still unseen. */
export function markWarningsSeen(db: Db, keys: readonly string[], today?: string): Alert[] {
  const alerts = listAlerts(db, today)
  const current = alerts.map((a) => a.key)
  const kept = pruneSeen([...getSetting(db, 'seenWarnings'), ...keys], current)
  updateSettings(db, { seenWarnings: kept })
  return getSetting(db, 'warningNotices') ? alerts.filter((a) => !kept.includes(a.key)) : []
}
