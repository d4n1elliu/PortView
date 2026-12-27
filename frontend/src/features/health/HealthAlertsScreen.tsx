import { useCallback, useState } from 'react'
import { Link } from 'react-router'

import { getHealthAlerts } from '../../api/health'
import type { AlertFilter, HistoryAlert } from '../../api/health'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatDate, formatRange } from '../../lib/format'
import { describeHealthAlert, healthTones } from '../../lib/health'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { HEALTH_SETTINGS, ROUTES } from '../../routes'

const emailLabels = {
  off: '',
  pending: 'Email pending',
  sent: 'Email sent',
  failed: 'Email delivery failed',
  cancelled: 'Email cancelled',
}
const emptyMessages = {
  all: 'No health alerts recorded yet.',
  active: 'No active health alerts.',
  resolved: 'No resolved health alerts yet.',
}

function HistoryRow({ item }: { item: HistoryAlert }) {
  const { title, detail, action, path, severity } = describeHealthAlert(item.details)
  const resolved = item.resolved_on
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm sm:px-6">
      <div className="min-w-0 space-y-1.5 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{title}</h3>
          {resolved ? (
            <Badge tone="positive">Resolved</Badge>
          ) : item.awaiting_data ? (
            <Badge tone="neutral">Awaiting data</Badge>
          ) : (
            <Badge tone={healthTones[severity]}>Active · {severity}</Badge>
          )}
        </div>
        <p className="text-slate-700">{detail}</p>
        {item.awaiting_data && (
          <p className={MUTED_TEXT}>This alert stays active until PortView can check it again.</p>
        )}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          <li>Opened {formatDate(item.opened_on)}</li>
          {(item.opened_on !== item.last_seen_on || item.awaiting_data) && (
            <li>Last seen {formatDate(item.last_seen_on)}</li>
          )}
          {resolved && <li>Resolved {formatDate(resolved)}</li>}
          {item.email_status !== 'off' && <li>{emailLabels[item.email_status]}</li>}
        </ul>
      </div>
      {!resolved && (
        <Link className={TEXT_LINK} to={path}>
          {action}
        </Link>
      )}
    </li>
  )
}

export default function HealthAlertsScreen() {
  const [filter, setFilter] = useState<AlertFilter>('all')
  const [offset, setOffset] = useState(0)
  const load = useCallback(
    (signal: AbortSignal) => getHealthAlerts(filter, offset, signal),
    [filter, offset],
  )
  const { state, reload } = useApiQuery(load)
  const page = state.status === 'loaded' ? state.data : null
  const filters = [
    ['all', 'All'],
    ['active', 'Active' + (page ? ' (' + page.active + ')' : '')],
    ['resolved', 'Resolved'],
  ] as const

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Portfolio health alerts</h1>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {page?.available && (
            <Link className={TEXT_LINK} to={HEALTH_SETTINGS}>
              Email preferences
            </Link>
          )}
          <Link className={TEXT_LINK} to={ROUTES.dashboard}>
            Back to dashboard
          </Link>
        </div>
      </div>
      <Card
        title="Alert history"
        padded={false}
        aside={
          <Button
            variant="secondary"
            disabled={state.status === 'loading'}
            onClick={() => {
              setOffset(0)
              reload()
            }}
          >
            Refresh
          </Button>
        }
      >
        {page && !page.available ? (
          <p className={MUTED_TEXT + ' px-4 pb-5 sm:px-6'}>
            Personal alert history is unavailable for this account. You can still check portfolio
            health on the dashboard.
          </p>
        ) : (
          <>
            <div className="space-y-3 px-4 pb-4 sm:px-6">
              <p className={MUTED_TEXT}>
                History updates after price refreshes. The dashboard shows live checks.
                {page?.checked_on && (
                  <span className="block font-medium">
                    Last checked {formatDate(page.checked_on)}
                  </span>
                )}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label="Filter health alerts"
                  className="flex flex-wrap gap-2"
                >
                  {filters.map(([value, label]) => (
                    <Button
                      key={value}
                      variant={filter === value ? 'primary' : 'secondary'}
                      aria-pressed={filter === value}
                      className="max-sm:px-2"
                      onClick={() => {
                        setOffset(0)
                        setFilter(value)
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <p className={MUTED_TEXT} role="status">
                  {state.status === 'loading'
                    ? 'Loading history…'
                    : page &&
                      page.items.length > 0 &&
                      formatRange(page.offset, page.items.length, page.total)}
                </p>
              </div>
            </div>
            {state.status === 'error' && (
              <LoadError className="px-4 pb-5 sm:px-6" message={state.message} onRetry={reload} />
            )}
            {page &&
              (page.items.length ? (
                <>
                  <ul
                    aria-label="Health alerts"
                    className="divide-y divide-slate-100 border-t border-slate-200"
                  >
                    {page.items.map((item) => (
                      <HistoryRow key={item.id} item={item} />
                    ))}
                  </ul>
                  <Pagination
                    offset={page.offset}
                    pageSize={page.limit}
                    total={page.total}
                    onChange={setOffset}
                  />
                </>
              ) : (
                <div className="border-t border-slate-200 px-4 py-5 text-sm sm:px-6" role="status">
                  {offset > 0 ? (
                    <Button variant="secondary" onClick={() => setOffset(0)}>
                      Return to first page
                    </Button>
                  ) : page.checked_on ? (
                    emptyMessages[filter]
                  ) : (
                    'Your first check will run after the next price refresh.'
                  )}
                </div>
              ))}
          </>
        )}
      </Card>
    </>
  )
}
