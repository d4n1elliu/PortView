import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { formatCount } from '../../lib/format'
import { HEADER_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'

const links = [
  { to: ROUTES.reports, label: 'Reports', icon: 'M3 16.5h14M5 13V8m5 5V3m5 10V6' },
  { to: ROUTES.statement, label: 'Statement', icon: 'M12 2H4v16h12V6l-4-4Zm0 0v4h4M7 10h6m-6 4h4' },
]

interface Props {
  unread: number | null
  loadingLayout: boolean
  onCustomise?: () => void
}

export default function DashboardHeader({ unread, loadingLayout, onCustomise }: Props) {
  const alertLabel = unread
    ? formatCount(unread, 'unread price alert', 'unread price alerts')
    : null
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
      <div className="@container/title mr-auto flex min-h-11 min-w-0 flex-1 basis-32 flex-wrap items-center gap-2 sm:min-h-10">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        {unread === null && (
          <span
            aria-hidden="true"
            className="h-8 w-20 rounded-full bg-slate-200 @min-[19rem]/title:w-38"
          />
        )}
        {unread !== null && alertLabel && (
          <Link
            className="inline-flex min-h-8 items-center rounded-full bg-slate-900 px-2 text-xs font-medium text-white hover:bg-slate-700 @min-[19rem]/title:px-3 @min-[19rem]/title:text-sm"
            aria-label={alertLabel}
            title={alertLabel}
            to={ROUTES.priceAlerts + '?unread=1'}
          >
            <span className="@min-[19rem]/title:hidden">{unread} unread</span>
            <span className="@max-[19rem]/title:hidden">{alertLabel}</span>
          </Link>
        )}
      </div>
      {loadingLayout && (
        <span aria-hidden="true" className="h-11 w-32 rounded-lg bg-slate-200 sm:h-10" />
      )}
      {onCustomise && (
        <Button
          variant="secondary"
          aria-haspopup="dialog"
          onClick={onCustomise}
          aria-label="Customise dashboard"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M2 6h3m4 0h9M2 14h9m4 0h3" />
            <circle cx="7" cy="6" r="2" />
            <circle cx="13" cy="14" r="2" />
          </svg>
          Customise
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2 max-md:w-full">
        {links.map(({ to, label, icon }) => (
          <Link
            key={to}
            to={to}
            aria-label={'Portfolio ' + label.toLowerCase()}
            className={HEADER_LINK + ' flex-1 sm:flex-none'}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={icon} />
            </svg>
            {label}
          </Link>
        ))}
      </div>
    </div>
  )
}
