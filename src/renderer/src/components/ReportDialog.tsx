import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { call } from '../lib/api'
import { useReportRequest } from '../lib/report'
import { errText } from '../pages/auth/parts'
import { Button, Field, Modal, Textarea } from './ui'
import { useToast } from './Toast'

/** Shows the problem report dialog whenever something asks for it (see lib/report.ts). Mounted once. */
export function ReportHost() {
  const [request, close] = useReportRequest()
  return request ? <ReportDialog code={request.code} onClose={close} /> : null
}

/**
 * The problem report: the whole text is shown here, read-only, before anything is saved, copied or opened on GitHub. It updates as
 * the person writes what happened. Nothing leaves the computer except by the person's own choice.
 */
export function ReportDialog({ code, onClose }: { code: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [what, setWhat] = useState('')
  const [preview, setPreview] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const introId = useId()
  const publicId = useId()
  const input = { ...(code ? { errorCode: code } : {}), ...(what.trim() ? { what } : {}) }

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      call('report.build', input).then(
        (r) => {
          if (!current) return
          setFailure(null)
          setPreview(r.text)
        },
        (e) => {
          if (!current) return
          setPreview('')
          setFailure(errText(e))
        }
      )
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [code, what]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal open title={t('report.title')} onClose={onClose} dirty={what.trim() !== ''} describedBy={`${introId} ${publicId}`}>
      <div className="flex flex-col gap-3">
        <p id={introId} className="text-[13px] text-muted">{t('report.intro')}</p>
        <p id={publicId} className="text-[13px] text-muted">{t('report.public')}</p>
        <Field label={t('report.what')} hint={t('report.whatWarning')}>
          {(id) => <Textarea id={id} rows={3} maxLength={2000} value={what} onChange={(e) => setWhat(e.target.value)} className="text-[13px]" />}
        </Field>
        {failure && (
          <p role="alert" className="selectable whitespace-pre-line text-[13px] text-negative">
            {failure}
          </p>
        )}
        <textarea
          readOnly
          aria-label={t('report.contents')}
          value={preview}
          className="selectable h-40 max-h-[35vh] w-full resize-y rounded-lg border border-input-border bg-surface px-3 py-2 font-mono text-xs"
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => void call('report.save', input).then((r) => r.saved && toast(t('report.saved')), (e) => toast(errText(e), 'error'))}>{t('report.save')}</Button>
          <Button
            disabled={!preview}
            onClick={() =>
              void navigator.clipboard.writeText(preview).then(
                () => toast(t('report.copied')),
                () => toast(t('report.copyFailed'), 'error')
              )
            }
          >
            {t('report.copy')}
          </Button>
          <Button variant="primary" onClick={() => void call('report.openIssue', input).then((r) => r.ok || toast(t('report.openFailed'), 'error'), (e) => toast(errText(e), 'error'))}>
            {t('report.github')}
          </Button>
          <Button onClick={onClose}>{t('modal.close')}</Button>
        </div>
      </div>
    </Modal>
  )
}
