import { useRef } from 'react'

import type { User } from '../../api/types'
import Pagination from '../../components/ui/Pagination'
import { formatCount, formatRange } from '../../lib/format'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import IssueControls from './IssueControls'
import IssueRow from './IssueRow'
import { CLEAR_FILTERS, PAGE_SIZE, type issueResults, type View } from './issues'
import { issueKey, type Filters } from './review'

interface Props {
  user: User
  currencies: string[]
  view: View
  results: ReturnType<typeof issueResults>
  update: (changes: Partial<Filters>) => void
}

export default function IssueQueue({ user, currencies, view, results, update }: Props) {
  const range = useRef<HTMLParagraphElement>(null)
  const { counts, currency, offset, total, page } = results
  const { priority, returnsOnly } = view
  const filters = { ...view, currency, offset }

  function moveTo(changes: Partial<Filters>) {
    update(changes)
    range.current?.focus({ preventScroll: true })
    range.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <section
      aria-labelledby="quality-heading"
      className="min-w-0 overflow-clip rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]"
    >
      <div className="space-y-3 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="quality-heading" className="text-lg font-semibold">
            {priority === 'Critical'
              ? 'Critical issues'
              : priority === 'Warning'
                ? 'Warnings'
                : 'Review queue'}
          </h2>
          <p
            ref={range}
            tabIndex={-1}
            role="status"
            className={MUTED_TEXT + ' scroll-mt-16 tabular-nums'}
          >
            {total > PAGE_SIZE
              ? 'Showing ' + formatRange(offset, page.length, total) + ' matching issues'
              : formatCount(total, 'matching issue', 'matching issues')}
          </p>
        </div>
        <IssueControls filters={filters} counts={counts} currencies={currencies} update={update} />
        {returnsOnly && (
          <p className={MUTED_TEXT}>
            Returns including cash need complete cash and trade history and current closing prices.
          </p>
        )}
      </div>
      {page.length ? (
        <>
          <ul
            aria-label="Issues to review"
            className="divide-y divide-slate-200 border-t border-slate-200"
          >
            {page.map((issue) => (
              <IssueRow
                key={issueKey(issue)}
                issue={issue}
                user={user}
                review={{ ...filters, reviewed: issueKey(issue), secondary: false }}
              />
            ))}
          </ul>
          <Pagination
            total={total}
            offset={offset}
            pageSize={PAGE_SIZE}
            onChange={(offset) => moveTo({ offset })}
          />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-x-3 border-t border-slate-200 p-5 text-sm">
          <p>No issues match these filters.</p>
          <button
            type="button"
            className={TEXT_LINK + ' min-h-11'}
            onClick={() => moveTo(CLEAR_FILTERS)}
          >
            Show all issues
          </button>
        </div>
      )}
    </section>
  )
}
