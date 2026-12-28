import type { SortBy } from '../../lib/sorting'
import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'
import Button from './Button'

interface Props<Key extends string> {
  sort: SortBy<Key>
  columns: Record<Key, string>
  onSort: (key: Key) => void
}

export default function CardSort<Key extends string>({ sort, columns, onSort }: Props<Key>) {
  const label = sort.direction === 'ascending' ? 'Sort descending' : 'Sort ascending'
  return (
    <div className="flex min-w-0 items-end gap-2 max-lg:col-span-2 sm:ml-auto">
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        Sort by
        <select
          className={TEXT_INPUT + ' sm:w-auto ' + FOCUS_OUTLINE}
          value={sort.key}
          onChange={(event) => onSort(event.target.value as Key)}
        >
          {Object.keys(columns).map((key) => (
            <option key={key} value={key}>
              {columns[key as Key]}
            </option>
          ))}
        </select>
      </label>
      <Button
        variant="secondary"
        className="size-11 shrink-0 p-0 sm:size-10"
        aria-label={label}
        title={label}
        onClick={() => onSort(sort.key)}
      >
        <span aria-hidden="true">{sort.direction === 'ascending' ? '↑' : '↓'}</span>
      </Button>
    </div>
  )
}
