import { Link } from 'react-router'

import PageHeader from '../../layouts/PageHeader'
import { FOCUS_OUTLINE, HEADER_LINK, HEADER_SHORTCUT } from '../../lib/styles'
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
          className={HEADER_LINK + ' max-[23rem]:px-2 max-[23rem]:text-xs'}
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
          className={HEADER_SHORTCUT + ' max-[23rem]:px-1 max-[23rem]:text-xs'}
          to={ROUTES.dashboard}
        >
          Back to dashboard
        </Link>
      </PageHeader>
      <nav
        aria-label="Portfolio reports"
        className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex"
      >
        {views.map(([id, label, to]) => (
          <Link
            key={id}
            to={to}
            aria-current={id === view ? 'page' : undefined}
            className={
              'flex min-h-11 grow items-center justify-center rounded-lg px-1 text-center text-xs font-medium min-[24rem]:text-sm sm:min-h-10 sm:px-5 ' +
              FOCUS_OUTLINE +
              (id === view
                ? ' bg-white text-slate-950 shadow-sm'
                : ' text-slate-600 hover:bg-white/70 hover:text-slate-900')
            }
          >
            {id === 'history' ? (
              <>
                <span className="max-sm:sr-only">{label}</span>
                <span className="sm:hidden" aria-hidden="true">
                  History
                </span>
              </>
            ) : (
              label
            )}
          </Link>
        ))}
      </nav>
    </div>
  )
}
