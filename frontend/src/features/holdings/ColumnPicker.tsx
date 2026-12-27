import { useState } from 'react'

import ReviewDialog from '../../components/ReviewDialog'
import Button from '../../components/ui/Button'
import Checkbox from '../../components/ui/Checkbox'
import type { HoldingSort } from '../savedViews/api'
import { HOLDING_COLUMNS } from './columns'

interface Props {
  hidden: HoldingSort[]
  sort: HoldingSort | null
  onApply: (hidden: HoldingSort[]) => void
}

export default function ColumnPicker({ hidden, sort, onApply }: Props) {
  const [draft, setDraft] = useState<HoldingSort[] | null>(null)

  return (
    <>
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        className="inline-flex items-center justify-center gap-2 px-3 text-slate-800"
        onClick={() => setDraft(hidden)}
      >
        <svg
          aria-hidden="true"
          className="size-4"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <rect x="2" y="3" width="16" height="14" rx="2" />
          <path d="M7.3 3v14M12.7 3v14" />
        </svg>
        Columns
      </Button>
      {draft && (
        <ReviewDialog
          title="Choose columns"
          action="Apply columns"
          reason={false}
          fixedActions
          onClose={() => setDraft(null)}
          onSave={async () => onApply(draft)}
        >
          <p className="text-slate-600">
            Choose the details shown in the table and cards. Security is always visible.
          </p>
          <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
            {HOLDING_COLUMNS.map(({ sortKey, header }) => (
              <Checkbox
                key={sortKey}
                label={header}
                checked={!draft.includes(sortKey)}
                disabled={sortKey === 'ticker'}
                onChange={(visible) =>
                  setDraft(visible ? draft.filter((key) => key !== sortKey) : [...draft, sortKey])
                }
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600">
              {HOLDING_COLUMNS.length - draft.length} of {HOLDING_COLUMNS.length} visible
            </span>
            <Button variant="secondary" disabled={!draft.length} onClick={() => setDraft([])}>
              Show all
            </Button>
          </div>
          {sort && draft.includes(sort) && (
            <p role="status" className="text-amber-800">
              Hiding the sorted column will restore ticker order.
            </p>
          )}
        </ReviewDialog>
      )}
    </>
  )
}
