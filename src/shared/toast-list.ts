/** Which toasts are on screen: the rules for adding one, kept apart from the component so they can be tested. */
export type ToastTone = 'success' | 'error'

export interface ToastLike {
  id: number
  tone: ToastTone
  message: string
  action?: unknown
}

/** More than this at once is a wall of text nobody reads. */
export const MAX_TOASTS = 3

/** An error with a button stays until it is closed: there may not be time to reach the button. */
export const toastStays = (t: Pick<ToastLike, 'tone' | 'action'>): boolean => t.tone === 'error' && !!t.action

/**
 * The list after `added` comes in. The same error again replaces the one on screen (so it shows once, and its
 * time starts over); at most MAX_TOASTS stay, the oldest go first.
 */
export function addToast<T extends ToastLike>(all: readonly T[], added: T): T[] {
  const kept = all.filter((t) => !(added.tone === 'error' && t.tone === 'error' && t.message === added.message))
  return [...kept, added].slice(-MAX_TOASTS)
}

/** The public code an error toast offers to report: only an error with a code, no action of its own and no dialog open (its focus trap would keep the button out of reach). */
export function reportableCode(tone: ToastTone, hasAction: boolean, modalOpen: boolean, codeInMessage: string | null): string | null {
  return tone === 'error' && !hasAction && !modalOpen ? codeInMessage : null
}
