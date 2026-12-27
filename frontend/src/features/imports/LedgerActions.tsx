import Button from '../../components/ui/Button'

export type LedgerPanel = 'import' | 'record' | 'history'

interface Props {
  editable: boolean
  disabled: boolean
  panel?: LedgerPanel
  onChange: (next?: LedgerPanel) => void
  recordLabel: string
}

export default function LedgerActions({ editable, disabled, panel, onChange, recordLabel }: Props) {
  return (
    <div className={editable ? 'grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto' : ''}>
      <Button
        variant="secondary"
        className="max-sm:px-2"
        aria-expanded={panel === 'history'}
        onClick={() => onChange(panel === 'history' ? undefined : 'history')}
      >
        Import history
      </Button>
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
            className="max-sm:col-span-2"
            disabled={disabled}
            onClick={() => onChange('record')}
          >
            {recordLabel}
          </Button>
        </>
      )}
    </div>
  )
}
