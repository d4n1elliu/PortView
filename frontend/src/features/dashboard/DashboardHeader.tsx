import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { formatCount } from '../../lib/format'
import { ROUTES } from '../../routes'

const links = [
  { to: ROUTES.reports, label: 'Reports', icon: 'M3 16.5h14M5 13V8m5 5V3m5 10V6' },
  { to: ROUTES.statement, label: 'Statement', icon: 'M12 2H4v16h12V6l-4-4Zm0 0v4h4M7 10h6m-6 4h4' },
]

interface Props {
  unread: number
  onCustomise?: () => void
}

export default function DashboardHeader({ unread, onCustomise }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="mr-auto flex min-w-0 flex-1 flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        {unread > 0 && (
          <Link
            className="rounded-full bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
            to={ROUTES.priceAlerts + '?unread=1'}
          >
            {formatCount(unread, 'unread price alert', 'unread price alerts')}
          </Link>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 max-md:order-last max-md:w-full">
        {links.map(({ to, label, icon }) => (
          <Link
            key={to}
            to={to}
            aria-label={'Portfolio ' + label.toLowerCase()}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 sm:min-h-0 sm:flex-none"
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
      {onCustomise && (
        <Button
          variant="secondary"
          aria-haspopup="dialog"
          onClick={onCustomise}
          className="inline-flex items-center gap-2"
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
    </div>
  )
}
