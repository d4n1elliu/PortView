import ActionIcon from '../../components/ui/ActionIcon'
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

const action = 'transition-none! max-sm:px-2'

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
          <ActionIcon name="download" />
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
            <ActionIcon name="upload" />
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
            <ActionIcon name="add" />
            {recordLabel}
          </Button>
        </div>
      )}
    </>
  )
}
