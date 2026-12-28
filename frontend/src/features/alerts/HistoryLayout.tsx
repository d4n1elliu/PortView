import { useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { FOCUS_OUTLINE, SUMMARY_BACKGROUND, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import CategoryIcon from '../notifications/CategoryIcon'

const histories = {
  inbox: { label: 'Notification centre', to: ROUTES.notifications, icon: 'inbox' },
  price: { label: 'Price alerts', to: ROUTES.priceAlerts, icon: 'watchlist' },
  health: { label: 'Health alerts', to: ROUTES.healthAlerts, icon: 'health' },
} as const

interface Props {
  view: keyof typeof histories
  count?: number
  label: string
  filters: ReactNode
  onClear?: () => void
  children: ReactNode
}

export default function HistoryLayout({ view, count, label, filters, onClear, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const [expanded, setExpanded] = useState(false)
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-5">
      <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
        <div
          className={
            SUMMARY_BACKGROUND +
            ' flex items-center gap-2 px-4 py-2 text-white sm:gap-3 sm:px-5 sm:py-3 lg:py-5'
          }
        >
          <span className="text-2xl font-semibold tracking-tight tabular-nums lg:text-3xl">
            {count ?? '—'}
          </span>
          <span className="text-sm font-medium text-slate-200">{label}</span>
          <button
            type="button"
            className="group ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-slate-500 px-3 text-sm font-medium focus-visible:outline-white sm:hidden"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded(!expanded)}
          >
            Filters
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="size-4 group-aria-expanded:rotate-180"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="m3 6 5 5 5-5" />
            </svg>
          </button>
        </div>
        <div
          ref={panel}
          id={panelId}
          className={
            'flex min-w-0 flex-wrap items-end gap-x-4 gap-y-3 p-4 text-sm lg:flex-col lg:items-stretch lg:gap-4 lg:p-5 ' +
            (expanded ? '' : 'max-sm:hidden')
          }
        >
          {filters}
          {onClear && (
            <button
              type="button"
              className={TEXT_LINK + ' min-h-11 text-left sm:min-h-10 lg:min-h-8'}
              onClick={() => {
                panel.current?.querySelector<HTMLElement>('button, select, input')?.focus()
                onClear()
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">{children}</div>
      <nav
        aria-label="Other alert histories"
        className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm"
      >
        {Object.entries(histories).map(
          ([key, { label, to, icon }]) =>
            key !== view && (
              <Link
                key={key}
                to={to}
                className={`flex min-h-11 items-center gap-3 px-4 py-3 font-medium hover:bg-slate-50 first:rounded-t-xl last:rounded-b-xl focus-visible:-outline-offset-2 sm:px-5 ${FOCUS_OUTLINE}`}
              >
                <CategoryIcon category={icon} />
                {label}
                <svg
                  aria-hidden="true"
                  className="ml-auto size-4 shrink-0 text-slate-600"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </Link>
            ),
        )}
      </nav>
    </div>
  )
}
