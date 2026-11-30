import { CheckCircle2, AlertCircle, AlertTriangle } from 'lucide-react'
import { createPortal } from 'react-dom'
import { codeIn } from '@shared/error-codes'
import { addToast, reportableCode, toastStays, type ToastTone } from '@shared/toast-list'
import i18n from '../i18n'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { fallbackFocus, openReport, rememberFocusBeforeToast } from '../lib/report'
import { modalIsOpen } from './ui'
import { createContext, useCallback, useId, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

type Tone = ToastTone
/** A button in the toast, e.g. "Show". */
export interface ToastAction {
  label: string
  onClick: () => void
}
interface Toast {
  id: number
  tone: Tone
  message: string
  action?: ToastAction
}

const Ctx = createContext<(message: string, tone?: Tone, action?: ToastAction) => void>(() => {})

const stays = toastStays

/** After a toast's button moved the person to another page: focus goes to that page's heading (it may still be loading), else the page's main area. */
function focusNewPage(tries = 0): void {
  const h1 = document.querySelector<HTMLElement>('main h1')
  if (h1) {
    h1.tabIndex = -1
    h1.focus()
  } else if (tries < 10) setTimeout(() => focusNewPage(tries + 1), 50)
  else fallbackFocus()?.focus()
}
const lifetime = (t: Toast): number => (t.tone === 'error' || t.action ? 7000 : 3500)

/** One toast. Its time starts over whenever the pointer or keyboard focus leaves it, and stands still while either is on it. */
function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const { t } = useTranslation()
  const [held, setHeld] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const messageId = useId()
  useEffect(() => {
    if (held || stays(toast)) return
    const timer = setTimeout(onClose, lifetime(toast))
    return () => clearTimeout(timer)
  }, [held]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div
      ref={box}
      role={toast.tone === 'error' ? 'alert' : undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-lg border border-border bg-surface px-4 py-3 text-[13px] shadow-lg"
    >
      {toast.tone === 'success' ? (
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-accent" />
      ) : toast.tone === 'warning' ? (
        <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
      ) : (
        <AlertCircle size={16} className="mt-0.5 shrink-0 text-negative" />
      )}
      <span id={messageId} className="selectable whitespace-pre-line">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          aria-describedby={messageId}
          className="font-medium text-accent hover:underline"
          onClick={() => {
            // The button is about to disappear: focus must not fall to the page's top.
            const hadFocus = box.current?.contains(document.activeElement) ?? false
            toast.action!.onClick()
            onClose()
            if (hadFocus) setTimeout(focusNewPage, 0)
          }}
        >
          {toast.action.label}
        </button>
      )}
      {stays(toast) && (
        <button type="button" aria-label={t('modal.close')} className="rounded-md p-0.5 text-muted hover:text-text"
          onClick={() => {
            // Focus must not fall to the page's top when the toast it is on disappears.
            if (box.current?.contains(document.activeElement)) fallbackFocus()?.focus()
            onClose()
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((message: string, tone: Tone = 'success', action?: ToastAction) => {
    const id = Date.now() + Math.random()
    // Where focus is now: a dialog opened from this toast gives it back there.
    if (document.activeElement !== document.body) rememberFocusBeforeToast(document.activeElement)
    // An error with a code in it offers to report it, unless the toast has an action of its own.
    // Not while a dialog is open: its focus trap would keep the button out of reach.
    const code = reportableCode(tone, !!action, modalIsOpen(), codeIn(message))
    const own = code ? { label: i18n.t('report.action'), onClick: () => openReport(code) } : action
    setToasts((all) => addToast(all, { id, tone, message, action: own }))
  }, [])
  return (
    <Ctx.Provider value={push}>
      {children}
      {/* On document.body and above the dialogs (z-50, the tour z-60), so an error raised inside a dialog is not hidden behind its backdrop. */}
      {createPortal(
        <div className="pointer-events-none fixed right-5 bottom-5 z-[70] flex flex-col gap-2">
          {/* Always there, so a message put into it is read out; errors are alerts of their own, outside it. */}
          <div role="status" aria-live="polite" className="flex flex-col gap-2">
            {toasts.filter((t) => t.tone !== 'error').map((t) => (
              <ToastItem key={t.id} toast={t} onClose={() => setToasts((all) => all.filter((x) => x.id !== t.id))} />
            ))}
          </div>
          <div className="flex flex-col gap-2">
            {toasts.filter((t) => t.tone === 'error').map((t) => (
              <ToastItem key={t.id} toast={t} onClose={() => setToasts((all) => all.filter((x) => x.id !== t.id))} />
            ))}
          </div>
        </div>,
        document.body
      )}
    </Ctx.Provider>
  )
}

export const useToast = () => useContext(Ctx)
