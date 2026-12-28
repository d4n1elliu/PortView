import Button from '../../components/ui/Button'

export type LedgerPanel = 'import' | 'record' | 'export'

interface Props {
  editable: boolean
  canExport: boolean
  disabled: boolean
  exportDisabled?: boolean
  recordLabel: string
  onChange: (next: LedgerPanel) => void
}

const action = 'inline-flex items-center justify-center gap-2 transition-none! max-sm:px-2'

export default function LedgerActions({
  editable,
  canExport,
  disabled,
  exportDisabled = disabled,
  recordLabel,
  onChange,
}: Props) {
  function openPanel(trigger: HTMLButtonElement, next: LedgerPanel) {
    trigger.focus({ preventScroll: true })
    onChange(next)
  }

  return (
    <>
      {canExport && (
        <Button
          variant="secondary"
          className={action}
          disabled={exportDisabled}
          aria-haspopup="dialog"
          onClick={(event) => openPanel(event.currentTarget, 'export')}
        >
          <svg
            aria-hidden="true"
            className="size-4"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 2v11m-4-4 4 4 4-4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
          </svg>
          Export CSV
        </Button>
      )}
      {editable && (
        <div className="flex items-center gap-2 max-sm:w-full max-sm:[&>button]:grow">
          <Button
            variant="secondary"
            className={action}
            aria-haspopup="dialog"
            disabled={disabled}
            onClick={(event) => openPanel(event.currentTarget, 'import')}
          >
            <svg
              aria-hidden="true"
              className="size-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 13V2m-4 4 4-4 4 4M3 12v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" />
            </svg>
            Import CSV
          </Button>
          <Button
            className={
              action +
              ' aria-disabled:cursor-not-allowed aria-disabled:bg-slate-200 aria-disabled:text-slate-600'
            }
            aria-disabled={disabled}
            aria-haspopup="dialog"
            onClick={(event) => {
              if (!disabled) openPanel(event.currentTarget, 'record')
            }}
          >
            <svg
              aria-hidden="true"
              className="size-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M10 3v14M3 10h14" />
            </svg>
            {recordLabel}
          </Button>
        </div>
      )}
    </>
  )
}
