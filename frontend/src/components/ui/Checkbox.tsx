import { FOCUS_OUTLINE } from '../../lib/styles'

interface CheckboxProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  title?: string
}

function Checkbox({ label, checked, onChange, disabled = false, title }: CheckboxProps) {
  return (
    <label
      title={title}
      className={`inline-flex min-h-11 items-center gap-2 text-sm select-none sm:min-h-10 sm:px-3 ${disabled ? 'cursor-not-allowed text-slate-500' : 'text-slate-700'}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className={`size-4 rounded border-slate-300 ${FOCUS_OUTLINE}`}
      />
      {label}
    </label>
  )
}

export default Checkbox
