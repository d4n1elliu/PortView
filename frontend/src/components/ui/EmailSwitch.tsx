import { useId } from 'react'
import type { ReactNode } from 'react'

import { FOCUS_OUTLINE, MUTED_TEXT } from '../../lib/styles'

interface EmailSwitchProps {
  label: string
  name?: string
  children: ReactNode
  enabled: boolean
  saving: boolean
  disabled: boolean
  onToggle: () => void
}

export default function EmailSwitch({
  label,
  name,
  children,
  enabled,
  saving,
  disabled,
  onToggle,
}: EmailSwitchProps) {
  const description = useId()
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="text-sm font-medium wrap-anywhere">{label}</p>
        <div id={description} className={MUTED_TEXT}>
          {children}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={name ?? label}
        aria-describedby={description}
        aria-checked={enabled}
        aria-busy={saving}
        disabled={saving || disabled}
        onClick={onToggle}
        className={
          'flex min-h-11 items-center gap-3 rounded-md text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ' +
          FOCUS_OUTLINE
        }
      >
        {saving ? 'Saving…' : enabled ? 'On' : 'Off'}
        <span
          aria-hidden="true"
          className={
            'flex h-6 w-11 items-center rounded-full p-0.5 ' +
            (enabled ? 'bg-slate-900' : 'bg-slate-400')
          }
        >
          <span
            className={
              'size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ' +
              (enabled ? 'translate-x-5' : '')
            }
          />
        </span>
      </button>
    </div>
  )
}
