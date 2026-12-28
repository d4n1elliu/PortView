import DateInput from './DateInput'

interface DateRangeInputsProps {
  from: string
  to: string
  stacked?: boolean
  onFromChange: (from: string) => void
  onToChange: (to: string) => void
}

function DateRangeInputs({ from, to, stacked, onFromChange, onToChange }: DateRangeInputsProps) {
  return (
    <>
      <DateInput
        label="From"
        value={from}
        max={to || undefined}
        onChange={onFromChange}
        stacked={stacked}
      />
      <DateInput
        label="To"
        value={to}
        min={from || undefined}
        onChange={onToChange}
        stacked={stacked}
      />
    </>
  )
}

export default DateRangeInputs
