import { FOCUS_OUTLINE } from '../../lib/styles'

interface Props<T extends string> {
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
}

export default function ViewSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: Props<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium"
    >
      {options.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === name}
          onClick={() => onChange(name)}
          className={
            'rounded-md px-3 py-1.5 ' +
            FOCUS_OUTLINE +
            (value === name
              ? ' bg-white text-slate-900 shadow-sm'
              : ' text-slate-600 hover:text-slate-900')
          }
        >
          {name}
        </button>
      ))}
    </div>
  )
}
