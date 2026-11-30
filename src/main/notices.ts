/**
 * New warnings outside the page: the tray line and tooltip follow the count. The check runs about every 10 minutes
 * (a balance warning depends on the date) and after data changes, only while unlocked. The page itself shows the
 * toast and the dot (renderer/lib/notices.ts); nothing here is a system notification.
 */
import { unseenWarnings } from '@core/notices'
import { logEvent } from './applog'
import { db, isUnlocked } from './session'
import { setTrayWarnings } from './tray'

export function refreshNotices(): void {
  let count = 0
  if (isUnlocked()) {
    try {
      count = unseenWarnings(db()).length
    } catch (err) {
      logEvent({ lvl: 'warn', area: 'alerts', op: 'alerts.show', err })
    }
  }
  setTrayWarnings(count)
}

export function startNoticeChecks(): void {
  setTimeout(refreshNotices, 30_000)
  setInterval(refreshNotices, 10 * 60_000)
}
