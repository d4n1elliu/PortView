import { useState } from 'react'
import { Link } from 'react-router'

import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount, formatDate, formatQuantity } from '../../lib/format'
import { ACTION_BUTTON, FOCUS_OUTLINE, HEADER_LINK, MUTED_TEXT } from '../../lib/styles'
import { HEALTH_SETTINGS, ROUTES } from '../../routes'
import HealthSettingsForm from './HealthSettingsForm'
import { getPortfolioHealth } from './api'
import { healthIssues, healthTones, severities } from './issues'
import type { Severity } from './issues'

const dots = { Critical: 'bg-red-600', Warning: 'bg-amber-500', Review: 'bg-slate-500' }

type Filter = Severity | 'All'

function SeverityFilters({
  issues,
  filter,
  select,
}: {
  issues: ReturnType<typeof healthIssues>
  filter: Filter
  select: (filter: Filter) => void
}) {
  return (
    <div
      aria-label="Filter alerts"
      role="group"
      className="grid w-full gap-1 rounded-lg bg-slate-50 p-1 @min-[15rem]/health:grid-cols-3 @2xl/health:flex @2xl/health:w-auto"
    >
      {severities.map((severity) => {
        const number = issues.filter((issue) => issue.severity === severity).length
        const selected = filter === severity
        return (
          <button
            key={severity}
            type="button"
            aria-pressed={selected}
            disabled={!number}
            className={
              'flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-1 rounded-md py-1.5 text-xs wrap-anywhere @2xl/health:min-h-8 @2xl/health:px-3 @2xl/health:text-sm disabled:text-slate-600 ' +
              FOCUS_OUTLINE +
              (selected ? ' bg-slate-900 text-white' : ' enabled:hover:bg-slate-200')
            }
            onClick={() => select(selected ? 'All' : severity)}
          >
            <span className="flex items-center gap-1.5">
              <span
                className={'size-2 rounded-full ' + (number ? dots[severity] : 'bg-slate-300')}
              />
              <span className="font-semibold tabular-nums">{number}</span>
            </span>{' '}
            {severity}
          </button>
        )
      })}
    </div>
  )
}

export default function PortfolioHealth({
  onRefresh,
  loadingSummary = false,
}: {
  onRefresh: () => void
  loadingSummary?: boolean
}) {
  const { state, reload } = useApiQuery(getPortfolioHealth)
  const [appliedLimit, setAppliedLimit] = useState<number | null>(null)

  const [expanded, setExpanded] = useState(false)
  const [filter, setFilter] = useState<Filter>('All')

  if (loadingSummary || state.status === 'loading')
    return (
      <p
        className={
          MUTED_TEXT +
          ' flex min-h-45 items-center rounded-lg border border-slate-200 bg-white px-5 sm:min-h-20 sm:px-6'
        }
      >
        Checking portfolio health…
      </p>
    )
  if (state.status === 'error')
    return (
      <LoadError message={'Could not check portfolio health. ' + state.message} onRetry={reload} />
    )
  const report = state.data
  const { drawdown, unavailable, preferences } = report
  const limit = appliedLimit ?? Number(preferences.drawdown_limit_pct)
  const issues = healthIssues(report, limit)
  const visible = issues.filter((issue) => filter === 'All' || issue.severity === filter)
  const count = formatCount(issues.length, 'alert', 'alerts')
  return (
    <section
      aria-label="Portfolio health"
      className="@container/health rounded-xl border border-slate-200 bg-white text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
        <div className="@max-2xl/health:w-full">
          <div className="flex flex-wrap items-center gap-2 @max-2xl/health:justify-between">
            <h2 className="text-base font-semibold">Portfolio health</h2>
            {report.has_activity && (
              <Badge
                tone={
                  issues.length
                    ? healthTones[issues[0].severity]
                    : unavailable.length
                      ? 'neutral'
                      : 'positive'
                }
              >
                {issues.length ? count : unavailable.length ? 'Partial checks' : 'No alerts'}
              </Badge>
            )}
          </div>
          <p className={MUTED_TEXT + ' mt-1 @max-md/health:text-xs'}>
            {report.has_activity
              ? 'As of ' + formatDate(report.as_of)
              : 'Checks start with your first trade or cash entry.'}
            {unavailable.length > 0 &&
              ' · ' + formatCount(unavailable.length, 'check', 'checks') + ' unavailable'}
          </p>
        </div>
        {issues.length > 0 && (
          <SeverityFilters
            issues={issues}
            filter={filter}
            select={(severity) => {
              setExpanded(true)
              setFilter(severity)
            }}
          />
        )}
        <div className="flex flex-wrap items-center gap-2 @max-2xl/health:w-full @max-2xl/health:[&>*]:grow">
          <Link className={HEADER_LINK} to={ROUTES.dataQuality}>
            Data quality
          </Link>
          {report.has_activity && (
            <Button
              variant="secondary"
              aria-expanded={expanded}
              onClick={() => {
                setExpanded(!expanded)
                setFilter('All')
              }}
            >
              {expanded ? 'Hide details' : issues.length ? 'View alerts' : 'View checks'}
            </Button>
          )}
          {preferences.can_manage && (
            <Link className={HEADER_LINK} to={ROUTES.healthAlerts}>
              Health alert history
            </Link>
          )}
        </div>
      </div>
      {expanded && report.has_activity && (
        <div className="border-t border-slate-200 px-4 pb-5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 aria-live="polite" className="font-semibold">
                {filter === 'All' ? 'All alerts' : filter + ' alerts'} ({visible.length})
              </h3>
              {filter !== 'All' && (
                <button type="button" className={ACTION_BUTTON} onClick={() => setFilter('All')}>
                  Show all
                </button>
              )}
            </div>
            <button
              type="button"
              className={ACTION_BUTTON}
              onClick={() => {
                setFilter('All')
                setAppliedLimit(null)
                reload()
                onRefresh()
              }}
            >
              Refresh dashboard
            </button>
          </div>
          {visible.length > 0 && (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {visible.map(({ severity, title, detail, path, action }) => (
                <li
                  key={path + title}
                  className="flex flex-col items-start gap-2 py-3 @2xl/health:flex-row @2xl/health:items-center @2xl/health:gap-4"
                >
                  <div className="@2xl/health:w-20">
                    <Badge tone={healthTones[severity]}>{severity}</Badge>
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{title}</p>
                    <p className="mt-0.5 text-slate-600">{detail}</p>
                  </div>
                  <Link className={ACTION_BUTTON} to={path}>
                    {action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {unavailable.length > 0 && (
            <div className="mb-4 rounded-md bg-slate-50 px-4 py-3 text-slate-600">
              <h3 className="font-medium text-slate-900">Unavailable checks</h3>
              {unavailable.map((message) => (
                <p key={message} className="mt-1">
                  {message}
                </p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
            <div className="max-w-2xl space-y-1 text-slate-600">
              <h3 className="font-medium text-slate-900">Alert settings</h3>
              <p>Drift uses saved targets. Concentration uses the saved limit or 25% by default.</p>
              <p>
                Drawdown uses the total-return peak since inception. Your alert limit is{' '}
                {formatQuantity(limit)}%.
              </p>
              {drawdown && (
                <p>
                  Current decline · {formatQuantity(Number(drawdown.decline_pct).toFixed(2))}% as of{' '}
                  {formatDate(drawdown.as_of)}
                </p>
              )}
              {preferences.can_manage && (
                <Link className={ACTION_BUTTON + ' mt-2'} to={HEALTH_SETTINGS}>
                  Manage health alert emails
                </Link>
              )}
            </div>
            <HealthSettingsForm
              initial={{ ...preferences, drawdown_limit_pct: String(limit) }}
              onApply={(value) => {
                setAppliedLimit(value)
                setFilter('All')
              }}
            />
          </div>
        </div>
      )}
    </section>
  )
}
