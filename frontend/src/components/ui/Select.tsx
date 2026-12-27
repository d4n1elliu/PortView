import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'

interface SelectProps {
  label: string
  value: string
  options: string[]
  allLabel: string
  onChange: (value: string) => void
}

function Select({ label, value, options, allLabel, onChange }: SelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${TEXT_INPUT} sm:w-auto ${FOCUS_OUTLINE}`}
    >
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}

export default Select
