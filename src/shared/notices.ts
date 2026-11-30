/**
 * When a new warning is shown, and how: pure rules, kept apart from the page so they can be tested.
 * The warnings themselves are in core/alerts; a warning is "seen" once the person has had it in front of them.
 */

/** The keys of `seen` that are still among the `current` warnings: a warning that went away is forgotten. */
export function pruneSeen(seen: readonly string[], current: readonly string[]): string[] {
  const now = new Set(current)
  return [...new Set(seen)].filter((k) => now.has(k))
}

/** The window is in front: visible and the one the person is typing in (not minimised, in the tray, behind other windows). */
export function windowInFront(s: { visible: boolean; focused: boolean }): boolean {
  return s.visible && s.focused
}

export type NoticeAction = 'none' | 'seen' | 'toast'

/**
 * What to do with new warnings right now.
 *  - nothing while the switch is off, there are none, or the window is not in front (the dot and the tray line wait for it);
 *  - on the Overview: they are marked seen, no toast (the rows are in view);
 *  - on another page: one toast, but not while a dialog is open (its focus trap keeps the button out of reach).
 */
export function noticeAction(s: { enabled: boolean; count: number; inFront: boolean; page: string; dialogOpen: boolean }): NoticeAction {
  if (!s.enabled || s.count === 0 || !s.inFront) return 'none'
  if (s.page === 'overview') return 'seen'
  return s.dialogOpen ? 'none' : 'toast'
}

/** What follows the Overview item's name for a screen reader (and in the compact sidebar's tooltip): ", 2 new warnings". */
export const warningSuffix = (count: number, newWarnings: (count: number) => string): string => (count > 0 ? `, ${newWarnings(count)}` : '')

/** The Overview item's accessible name: "Overview, 2 new warnings". */
export const overviewLabel = (name: string, count: number, newWarnings: (count: number) => string): string => name + warningSuffix(count, newWarnings)
