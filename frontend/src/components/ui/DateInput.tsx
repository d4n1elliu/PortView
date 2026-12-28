import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'

interface DateInputProps {
  label: string
  value: string
  min?: string
  max?: string
  stacked?: boolean
  onChange: (value: string) => void
}

function DateInput({ label, value, min, max, stacked, onChange }: DateInputProps) {
  return (
    <label
      className={
        'flex w-full min-w-0 flex-col gap-1 text-sm text-slate-700' +
        (stacked ? '' : ' sm:w-auto sm:flex-row sm:items-center sm:gap-2')
      }
    >
      {label}
      <input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(event) => onChange(event.target.value)}
        className={`${TEXT_INPUT} ${FOCUS_OUTLINE}` + (stacked ? '' : ' sm:w-40')}
      />
    </label>
  )
}

export default DateInput
