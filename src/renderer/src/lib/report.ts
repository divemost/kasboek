import { useEffect, useState } from 'react'

/** The problem report dialog is opened from many places (toasts, form errors, the error screen, Settings): they ask here, one host shows it. */
export interface ReportRequest {
  /** The public code (AREA-NNN) of the error being reported, if any. */
  code: string | null
}

type Listener = (request: ReportRequest | null) => void
const listeners = new Set<Listener>()

export function openReport(code: string | null = null): void {
  listeners.forEach((l) => l({ code }))
}

/** The open request of the report dialog, and a way to close it. */
export function useReportRequest(): [ReportRequest | null, () => void] {
  const [request, setRequest] = useState<ReportRequest | null>(null)
  useEffect(() => {
    listeners.add(setRequest)
    return () => void listeners.delete(setRequest)
  }, [])
  return [request, () => setRequest(null)]
}

/** The control that had focus before a toast took it, so a dialog opened from the toast can give focus back to something that still exists. */
let beforeToast: HTMLElement | null = null
export const rememberFocusBeforeToast = (el: EventTarget | null): void => {
  if (el instanceof HTMLElement) beforeToast = el
}
/** Where focus goes when a dialog closes and the control that opened it is gone: the one before the toast, or the page's main area. */
export function fallbackFocus(): HTMLElement | null {
  if (beforeToast?.isConnected) return beforeToast
  const main = document.querySelector<HTMLElement>('main')
  if (main) main.tabIndex = -1
  return main
}
