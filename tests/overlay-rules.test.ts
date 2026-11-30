import { describe, expect, it } from 'vitest'
import { focusIsLost, modalStack } from '@shared/modal-close'
import { MAX_TOASTS, addToast, reportableCode, toastStays, type ToastLike } from '@shared/toast-list'

const toast = (id: number, message: string, tone: ToastLike['tone'] = 'error', action?: unknown): ToastLike => ({ id, tone, message, action })

describe('toasts', () => {
  it('keeps an error or warning with a button until it is closed, and lets the others go', () => {
    expect(toastStays(toast(1, 'x', 'error', {}))).toBe(true)
    expect(toastStays(toast(1, 'x', 'error'))).toBe(false)
    expect(toastStays(toast(1, 'x', 'warning', {}))).toBe(true)
    expect(toastStays(toast(1, 'x', 'warning'))).toBe(false)
    expect(toastStays(toast(1, 'x', 'success', {}))).toBe(false)
  })

  it('shows the same error once, as the newest, so its time starts over', () => {
    const list = addToast([toast(1, 'Disk full'), toast(2, 'Other')], toast(3, 'Disk full'))
    expect(list.map((t) => t.id)).toEqual([2, 3])
  })

  it('does not merge a success with an error that reads the same, nor two successes', () => {
    expect(addToast([toast(1, 'Saved', 'success')], toast(2, 'Saved', 'success'))).toHaveLength(2)
    expect(addToast([toast(1, 'Saved', 'error')], toast(2, 'Saved', 'success'))).toHaveLength(2)
  })

  it('stacks at most three, the oldest going first', () => {
    let list: ToastLike[] = []
    for (let i = 1; i <= 5; i++) list = addToast(list, toast(i, `message ${i}`))
    expect(MAX_TOASTS).toBe(3)
    expect(list.map((t) => t.id)).toEqual([3, 4, 5])
  })

  it('offers to report an error with a code, but not with an action of its own or while a dialog is open', () => {
    expect(reportableCode('error', false, false, 'UPD-024')).toBe('UPD-024')
    expect(reportableCode('error', true, false, 'UPD-024')).toBeNull()
    expect(reportableCode('error', false, true, 'UPD-024')).toBeNull()
    expect(reportableCode('success', false, false, 'UPD-024')).toBeNull()
    expect(reportableCode('error', false, false, null)).toBeNull()
  })
})

describe('focus after a dialog closes', () => {
  const body = {}
  it('falls back when focus is lost or was still in the dialog', () => {
    expect(focusIsLost(null, body, false)).toBe(true)
    expect(focusIsLost(body, body, false)).toBe(true)
    expect(focusIsLost({}, body, true)).toBe(true)
  })

  it('leaves focus alone where the person put it', () => {
    expect(focusIsLost({}, body, false)).toBe(false)
  })
})

describe('dialogs on top of each other', () => {
  it('lets only the top one answer Escape, and the one below when it is gone', () => {
    const stack: symbol[] = []
    const first = Symbol('first')
    const second = Symbol('second')
    modalStack.open(stack, first)
    modalStack.open(stack, second)
    expect(modalStack.answersEscape(stack, second)).toBe(true)
    expect(modalStack.answersEscape(stack, first)).toBe(false)
    modalStack.close(stack, second)
    expect(modalStack.answersEscape(stack, first)).toBe(true)
  })

  it('closes one that is not on top without disturbing the others, and twice without harm', () => {
    const stack: symbol[] = []
    const [a, b, c] = [Symbol('a'), Symbol('b'), Symbol('c')] as [symbol, symbol, symbol]
    for (const m of [a, b, c]) modalStack.open(stack, m)
    modalStack.close(stack, b)
    modalStack.close(stack, b)
    expect(stack).toEqual([a, c])
    expect(modalStack.answersEscape(stack, c)).toBe(true)
  })
})
