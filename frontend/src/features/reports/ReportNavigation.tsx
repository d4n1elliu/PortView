import { Link } from 'react-router'

import PageHeader from '../../layouts/PageHeader'
import { FOCUS_OUTLINE } from '../../lib/styles'
import { reportPath, REPORT_SETTINGS, ROUTES } from '../../routes'

const views = [
  ['weekly', 'Weekly', reportPath('weekly')],
  ['monthly', 'Monthly', reportPath('monthly')],
  ['statement', 'Statement', ROUTES.statement],
  ['history', 'Delivery history', ROUTES.reports + '?view=history'],
] as const

export default function ReportNavigation({ view }: { view: (typeof views)[number][0] }) {
  return (
    <div className="space-y-4 print:hidden">
      <PageHeader title={view === 'statement' ? 'Portfolio statement' : 'Portfolio reports'}>
        <Link
          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50"
          to={REPORT_SETTINGS}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          >
            <rect x="1.75" y="3.75" width="16.5" height="12.5" rx="2" />
            <path d="m2.5 5 7.5 6 7.5-6" />
          </svg>
          Email preferences
        </Link>
        <Link
          className="inline-flex min-h-10 items-center rounded-md px-2 text-sm font-medium text-slate-600 hover:underline"
          to={ROUTES.dashboard}
        >
          Back to dashboard
        </Link>
      </PageHeader>
      <nav
        aria-label="Portfolio reports"
        className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex"
      >
        {views.map(([id, label, to]) => (
          <Link
            key={id}
            to={to}
            aria-current={id === view ? 'page' : undefined}
            className={
              'flex min-h-11 items-center justify-center rounded-lg px-2 text-center text-sm font-medium sm:min-h-9 sm:px-5 ' +
              FOCUS_OUTLINE +
              (id === view
                ? ' bg-white text-slate-950 shadow-sm'
                : ' text-slate-600 hover:bg-white/70 hover:text-slate-900')
            }
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  )
}
