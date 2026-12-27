import type { ImportRowError } from '../api/types'

export default function ImportErrors({ errors }: { errors: ImportRowError[] }) {
  if (!errors.length) return null
  return (
    <ul className="max-h-48 overflow-auto" tabIndex={0}>
      {errors.map(({ row, column, message }, i) => (
        <li key={i}>
          Row {row}, {column} · {message}
        </li>
      ))}
    </ul>
  )
}
