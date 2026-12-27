import { useState } from 'react'
import { Link } from 'react-router'
import { getPortfolioHealth } from '../api/health'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatDate, formatQuantity } from '../lib/format'
import { healthIssues, severities } from '../lib/health'
import type { Severity } from '../lib/health'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import Badge from './ui/Badge'
import Button from './ui/Button'
import LoadError from './ui/LoadError'

const tones = { Critical: 'negative', Warning: 'warning', Review: 'neutral' } as const
const dots = { Critical: 'bg-red-600', Warning: 'bg-amber-500', Review: 'bg-slate-500' }
const preference = 'portview.drawdownLimitPct'
const defaultLimit = 10

function validLimit(value: number) {
  return value >= 0.01 && value <= 100 && Number(value.toFixed(2)) === value
}

function initialLimit() {
  try {
    const saved = Number(localStorage.getItem(preference))
    return validLimit(saved) ? saved : defaultLimit
  } catch {
    return defaultLimit
  }
}

function DrawdownLimit({
  limit,
  temporary,
  apply,
}: {
  limit: number
  temporary: boolean
  apply: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(limit))
  const value = Number(draft)
  const valid = validLimit(value)
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 sm:w-64"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        apply(value)
      }}
    >
      <label className="text-sm font-medium">
        Drawdown limit (%)
        <input
          className={TEXT_INPUT + ' mt-1 block max-w-36'}
          type="number"
          required
          min="0.01"
          max="100"
          step="0.01"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-invalid={!valid}
          aria-describedby="drawdown-limit-note"
        />
      </label>
      <Button disabled={!valid || value === limit} className="h-10" type="submit">
        Apply
      </Button>
      <p id="drawdown-limit-note" className={MUTED_TEXT + ' w-full'} aria-live="polite">
        {!valid
          ? 'Enter 0.01 to 100 with up to two decimal places.'
          : temporary
            ? 'Storage unavailable. This limit applies until you leave the dashboard.'
            : 'Applies to this browser only.'}
      </p>
    </form>
  )
}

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
      className="grid w-full grid-cols-3 gap-1 sm:flex sm:w-auto sm:gap-2"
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
              'flex flex-col items-center gap-1 rounded-md py-2 text-xs sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm disabled:text-slate-400 ' +
              FOCUS_OUTLINE +
              (selected ? ' bg-slate-900 text-white' : ' enabled:hover:bg-slate-100')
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

export default function PortfolioHealth({ onRefresh }: { onRefresh: () => void }) {
  const { state, reload } = useApiQuery(getPortfolioHealth)
  const [limit, setLimit] = useState(initialLimit)
  const [temporary, setTemporary] = useState(false)

  const [expanded, setExpanded] = useState(false)
  const [filter, setFilter] = useState<Filter>('All')

  function applyLimit(value: number) {
    try {
      localStorage.setItem(preference, String(value))
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
    setLimit(value)
    setFilter('All')
  }

  if (state.status === 'loading') return <p className={MUTED_TEXT}>Checking portfolio health…</p>
  if (state.status === 'error')
    return (
      <LoadError message={'Could not check portfolio health. ' + state.message} onRetry={reload} />
    )
  const report = state.data
  const { drawdown, unavailable } = report
  const issues = healthIssues(report, limit)
  const visible = issues.filter((issue) => filter === 'All' || issue.severity === filter)
  const count = formatCount(issues.length, 'alert', 'alerts')
  return (
    <section
      aria-label="Portfolio health"
      className="rounded-lg border border-slate-200 bg-white text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 sm:gap-y-3 sm:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Portfolio health</h2>
            {report.has_activity && (
              <Badge
                tone={
                  issues.length
                    ? tones[issues[0].severity]
                    : unavailable.length
                      ? 'neutral'
                      : 'positive'
                }
              >
                {issues.length ? count : unavailable.length ? 'Partial checks' : 'No alerts'}
              </Badge>
            )}
          </div>
          <p className={MUTED_TEXT + ' mt-1 max-sm:text-xs'}>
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
        {report.has_activity && (
          <Button
            variant="secondary"
            className="w-full sm:w-auto"
            aria-expanded={expanded}
            onClick={() => {
              setExpanded(!expanded)
              setFilter('All')
            }}
          >
            {expanded ? 'Hide details' : issues.length ? 'View alerts' : 'View checks'}
          </Button>
        )}
      </div>
      {expanded && report.has_activity && (
        <div className="border-t border-slate-200 px-5 pb-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-3">
              <h3 aria-live="polite" className="font-semibold">
                {filter === 'All' ? 'All alerts' : filter + ' alerts'} ({visible.length})
              </h3>
              {filter !== 'All' && (
                <button type="button" className={TEXT_LINK} onClick={() => setFilter('All')}>
                  Show all
                </button>
              )}
            </div>
            <button
              type="button"
              className={TEXT_LINK + ' text-xs sm:text-sm'}
              onClick={() => {
                setFilter('All')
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
                  className="flex flex-col items-start gap-2 py-3 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="sm:w-20">
                    <Badge tone={tones[severity]}>{severity}</Badge>
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{title}</p>
                    <p className="mt-0.5 text-slate-600">{detail}</p>
                  </div>
                  <Link className={TEXT_LINK} to={path}>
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
            </div>
            <DrawdownLimit limit={limit} temporary={temporary} apply={applyLimit} />
          </div>
        </div>
      )}
    </section>
  )
}
