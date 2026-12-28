import { FOCUS_OUTLINE } from '../../lib/styles'

interface Props<T extends string> {
  label: string
  options: readonly T[]
  labels?: Record<T, string>
  value: T
  onChange: (value: T) => void
}

export default function ViewSwitch<T extends string>({
  label,
  options,
  labels,
  value,
  onChange,
}: Props<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap rounded-lg bg-slate-100 p-1 text-sm font-medium"
    >
      {options.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === name}
          onClick={() => onChange(name)}
          className={
            'min-w-0 grow rounded-md px-2 py-1.5 wrap-anywhere max-sm:min-h-11 sm:px-3 ' +
            FOCUS_OUTLINE +
            (value === name
              ? ' bg-white text-slate-900 shadow-sm'
              : ' text-slate-600 hover:text-slate-900')
          }
        >
          {labels?.[name] ?? name}
        </button>
      ))}
    </div>
  )
}
