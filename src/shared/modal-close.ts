// What a dialog does when the person tries to close it. A click on the dimmed background never
// closes a form by accident; Escape and the close button ask first when something was typed.
export type CloseSource = 'backdrop' | 'escape' | 'button'

export function closeAction(o: { source: CloseSource; dirty?: boolean; closeOnBackdrop?: boolean; dismissible?: boolean }): 'close' | 'confirm' | 'ignore' {
  if (o.dismissible === false) return 'ignore'
  if (o.source === 'backdrop' && !o.closeOnBackdrop) return 'ignore'
  return o.dirty ? 'confirm' : 'close'
}

/** After a dialog closes: focus is lost when it is on the page's top (nothing, or the body) or still inside the closing dialog. Focus the person put elsewhere is not. */
export const focusIsLost = (active: unknown, body: unknown, insideDialog: boolean): boolean => !active || active === body || insideDialog

/** The open dialogs, the last one on top: only that one answers Escape. */
export const modalStack = {
  open: (stack: symbol[], id: symbol): void => void stack.push(id),
  close: (stack: symbol[], id: symbol): void => void (stack.includes(id) && stack.splice(stack.indexOf(id), 1)),
  answersEscape: (stack: symbol[], id: symbol): boolean => stack[stack.length - 1] === id
}

/**
 * Tab inside a dialog stays inside it: from the last control it goes to the first, and Shift+Tab from the first to the last.
 * `index` is the position of the focused control among the dialog's controls (-1 when focus is on the dialog itself or outside).
 * null = let the browser move focus as usual.
 */
export function tabWrap(index: number, count: number, shift: boolean): 'first' | 'last' | null {
  if (count === 0) return null
  if (index === -1) return shift ? 'last' : 'first'
  if (shift && index === 0) return 'last'
  if (!shift && index === count - 1) return 'first'
  return null
}
