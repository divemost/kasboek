import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { noticeAction, windowInFront } from '@shared/notices'
import type { Alert } from '@shared/types'
import type { Page } from '../App'
import { modalIsOpen } from '../components/ui'
import { useToast } from '../components/Toast'
import { alertText } from './alert-text'
import { call } from './api'
import { useSettings } from './settings'

const CHECK_MS = 10 * 60_000

const inFrontNow = (): boolean => windowInFront({ visible: document.visibilityState === 'visible', focused: document.hasFocus() })

/**
 * New warnings: a toast when the window is in front on another page, and the number for the dot on the Overview item.
 * A warning is seen when the Overview is shown with it while the window is in front, or when "Show" is pressed. The rules
 * are in shared/notices.ts; the main process keeps the seen keys and the tray line. Returns how many are new (0 when switched off).
 */
export function useWarningNotices(page: Page, go: (page: Page) => void): number {
  const { t } = useTranslation()
  const toast = useToast()
  const { settings, money, fmt } = useSettings()
  const enabled = settings.warningNotices
  const [unseen, setUnseen] = useState<Alert[]>([])
  const [inFront, setInFront] = useState(inFrontNow)
  // Warnings already announced in a toast this session: they stay new (the dot) but never pop up twice.
  const toasted = useRef(new Set<string>())
  const latest = useRef({ go, t, money, fmt, toast })
  latest.current = { go, t, money, fmt, toast }

  const load = useCallback(() => void call('notices.unseen').then(setUnseen, () => {}), [])
  useEffect(() => {
    load()
    const timer = setInterval(load, CHECK_MS)
    const off = window.kasboek.onEvent((e) => {
      if (e.type === 'data.changed' || e.type === 'settings.changed') load()
      if (e.type === 'notices.show') latest.current.go('overview')
    })
    return () => {
      clearInterval(timer)
      off()
    }
  }, [load])

  useEffect(() => {
    const update = (): void => setInFront(inFrontNow())
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const shown = enabled ? unseen : []
  useEffect(() => {
    const action = noticeAction({ enabled, count: shown.length, inFront, page, dialogOpen: modalIsOpen() })
    if (action === 'seen') {
      void call('notices.markSeen', { keys: shown.map((a) => a.key) }).then(setUnseen, () => {})
    } else if (action === 'toast') {
      const fresh = shown.filter((a) => !toasted.current.has(a.key))
      if (fresh.length === 0) return
      fresh.forEach((a) => toasted.current.add(a.key))
      const { go: goTo, t: tr, money: m, fmt: f, toast: push } = latest.current
      const only = fresh.length === 1 ? fresh[0]! : null
      push(only ? alertText(tr, only, m, f) : tr('notices.new', { count: fresh.length }), 'warning', {
        label: tr('notices.show'),
        onClick: () => {
          if (only) {
            void call('notices.markSeen', { keys: [only.key] }).then(setUnseen, () => {})
            goTo(only.kind === 'budget' ? 'budgets' : 'recurring')
          } else goTo('overview')
        }
      })
    }
  }, [enabled, shown.length, unseen, inFront, page]) // eslint-disable-line react-hooks/exhaustive-deps
  return shown.length
}
