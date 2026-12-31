import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, messageFrom } from '../api/client'
import { TEXT_INPUT } from '../lib/styles'
import Alert from './ui/Alert'
import Button from './ui/Button'

interface Props {
  title: string
  children: ReactNode
  action?: string
  busyLabel?: string
  failureMessage?: string
  fixedActions?: boolean
  saveDisabled?: boolean
  onClose: () => void
  onSave?: (data: FormData) => Promise<void>
  reason?: boolean
}

function ReviewDialog({
  title,
  children,
  action,
  busyLabel = 'Saving…',
  failureMessage = 'Could not save this change.',
  fixedActions = false,
  onClose,
  onSave,
  reason = true,
  saveDisabled,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [matchingTrade, setMatchingTrade] = useState(false)
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      // A responsive layout change can replace the button the browser would refocus.
      if (opener?.id && !opener.isConnected) document.getElementById(opener.id)?.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="review-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
      className="m-auto max-h-[90dvh] w-[min(46rem,94vw)] overflow-y-auto overscroll-contain rounded-xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/40 sm:scroll-pb-24"
    >
      <form
        className={fixedActions ? 'flex max-h-[90dvh] flex-col' : undefined}
        onSubmit={async (e) => {
          e.preventDefault()
          if (!onSave || !action || busy || saveDisabled) return
          const data = new FormData(e.currentTarget)
          if (reason && !String(data.get('reason') ?? '').trim()) {
            setError('Enter a reason for this change.')
            return
          }
          setBusy(true)
          setError('')
          try {
            await onSave(data)
            onClose()
          } catch (err) {
            setMatchingTrade(
              err instanceof ApiError &&
                !!err.body &&
                typeof err.body === 'object' &&
                'code' in err.body &&
                err.body.code === 'matching_trade',
            )
            setError(messageFrom(err, failureMessage))
          } finally {
            setBusy(false)
          }
        }}
      >
        <div
          className={
            'space-y-4 p-4 sm:p-6' +
            (fixedActions ? ' min-h-0 scroll-py-6 overflow-y-auto overscroll-contain' : '')
          }
        >
          <h2 id="review-title" className="text-lg font-semibold wrap-anywhere">
            {title}
          </h2>
          <fieldset
            className="min-w-0 space-y-4 text-sm"
            disabled={busy}
            onChange={(e) => {
              const field = e.target
              if (!['reason', 'allow_match'].includes(field.name)) {
                setMatchingTrade(false)
                setError('')
              }
            }}
          >
            {children}
            {action && reason && (
              <label className="block font-medium">
                Reason for change
                <input className={TEXT_INPUT + ' mt-1'} name="reason" maxLength={500} required />
              </label>
            )}
            {error && !fixedActions && <Alert variant="error">{error}</Alert>}
            {matchingTrade && (
              <label className="flex items-center gap-2">
                <input type="checkbox" name="allow_match" required />
                This is a separate trade
              </label>
            )}
          </fieldset>
        </div>
        <div className="bottom-0 flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:sticky sm:px-6 sm:py-4">
          {error && fixedActions && (
            <div className="w-full text-sm">
              <Alert variant="error">{error}</Alert>
            </div>
          )}
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {action ? 'Cancel' : 'Close'}
          </Button>
          {action && (
            <Button type="submit" disabled={busy || saveDisabled}>
              {busy ? busyLabel : action}
            </Button>
          )}
        </div>
      </form>
    </dialog>
  )
}
export default ReviewDialog
