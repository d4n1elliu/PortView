import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'

interface SelectProps {
  label: string
  value: string
  options: string[]
  allLabel: string
  keepSelection?: boolean
  fullWidth?: boolean
  onChange: (value: string) => void
}

function Select({
  label,
  value,
  options,
  allLabel,
  keepSelection,
  fullWidth,
  onChange,
}: SelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${TEXT_INPUT} max-w-full ${FOCUS_OUTLINE}` + (fullWidth ? '' : ' sm:w-auto')}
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
