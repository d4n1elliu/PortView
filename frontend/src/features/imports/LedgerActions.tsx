import Button from '../../components/ui/Button'

export type LedgerPanel = 'import' | 'record' | 'history' | 'export'

interface Props {
  editable: boolean
  canExport: boolean
  exportDisabled?: boolean
  historical?: boolean
  disabled: boolean
  panel?: LedgerPanel
  onChange: (next?: LedgerPanel) => void
  recordLabel: string
}

export default function LedgerActions({
  editable,
  canExport,
  historical,
  disabled,
  exportDisabled = disabled,
  panel,
  onChange,
  recordLabel,
}: Props) {
  const grouped = !historical && (editable || canExport)
  return (
    <div className={grouped ? 'grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto' : ''}>
      {!historical && (
        <Button
          variant="secondary"
          className="max-sm:px-2"
          aria-expanded={panel === 'history'}
          onClick={() => onChange(panel === 'history' ? undefined : 'history')}
        >
          Import history
        </Button>
      )}
      {canExport && (
        <Button
          variant="secondary"
          className="max-sm:px-2"
          aria-haspopup="dialog"
          disabled={exportDisabled}
          onClick={() => onChange('export')}
        >
          Export CSV
        </Button>
      )}
      {editable && (
        <>
          <Button
            variant="secondary"
            className="max-sm:px-2"
            disabled={disabled}
            onClick={() => onChange('import')}
          >
            Import CSV
          </Button>
          <Button
            className={
              'aria-disabled:cursor-not-allowed aria-disabled:bg-slate-200 aria-disabled:text-slate-600 ' +
              (canExport ? 'max-sm:px-2' : 'max-sm:col-span-2')
            }
            aria-haspopup="dialog"
            aria-disabled={disabled}
            onClick={(event) => {
              if (disabled) return
              event.currentTarget.focus({ preventScroll: true })
              onChange('record')
            }}
          >
            {recordLabel}
          </Button>
        </>
      )}
    </div>
  )
}
