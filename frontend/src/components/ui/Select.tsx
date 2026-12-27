import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'

interface SelectProps {
  label: string
  value: string
  options: string[]
  allLabel: string
  keepSelection?: boolean
  onChange: (value: string) => void
}

function Select({ label, value, options, allLabel, keepSelection, onChange }: SelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${TEXT_INPUT} max-w-full sm:w-auto ${FOCUS_OUTLINE}`}
    >
      <option value="">{allLabel}</option>
      {keepSelection && value && !options.includes(value) && <option value={value}>{value}</option>}
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}

export default Select
