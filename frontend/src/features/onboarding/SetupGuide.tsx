import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { listHoldings } from '../../api/holdings'
import type { User } from '../../api/types'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { allPositionsClosed } from '../../lib/holdings'
import { can } from '../../lib/roles'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { getCashBalances } from '../cash/api'
import DismissWelcome from './DismissWelcome'
import { setupChecks } from './setup'

async function loadSetup(signal: AbortSignal) {
  const [holdings, balances] = await Promise.all([
    listHoldings({ includeClosed: true }, signal),
    getCashBalances(signal),
  ])
  const checks = setupChecks(holdings, balances)
  return { ...checks, closed: checks.trades.status === 'complete' && allPositionsClosed(holdings) }
}

const fromGuide = { fromSetup: true }

function SetupGuide({ user }: { user: User }) {
  const { state, reload } = useApiQuery(loadSetup)
  return (
    <>
      {state.status === 'loading' && (
        <p role="status" className={MUTED_TEXT}>
          Checking the portfolio…
        </p>
      )}
      {state.status === 'error' && (
        <LoadError message={'Could not check the portfolio. ' + state.message} onRetry={reload} />
      )}
      {state.status === 'loaded' && <Checklist checks={state.data} user={user} />}
      {state.status !== 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={MUTED_TEXT}>Checks update each time you return to this guide.</p>
          <Button variant="secondary" onClick={reload} disabled={state.status === 'loading'}>
            Refresh checks
          </Button>
        </div>
      )}
    </>
  )
}

function Checklist({
  checks,
  user,
}: {
  checks: Awaited<ReturnType<typeof loadSetup>>
  user: User
}) {
  const navigate = useNavigate()
  const operations = can(user, 'import_trades')
  const steps = [
    {
      ...checks.cash,
      title: 'Opening cash',
      path: ROUTES.cash,
      link: 'Open Cash',
      details:
        operations && checks.cash.status !== 'complete' ? (
          <>
            Match deposits to your statement, starting on or before the first purchase. For a
            missing deposit, choose <strong>Record transfer</strong> and select{' '}
            <strong>Deposit</strong>. For multiple transfers, choose <strong>Import CSV</strong>.
            Use the original date, currency and amount.
          </>
        ) : (
          <>
            In Cash, select <strong>Transfers only</strong>. Check the first deposit in each
            currency against the date and amount on your statement.
          </>
        ),
    },
    {
      ...checks.trades,
      title: 'Trade history',
      path: ROUTES.trades,
      link: 'Open Trades',
      details:
        operations && checks.trades.status !== 'complete' ? (
          <>
            Choose <strong>Record trade</strong> for a single buy or sell. For a file, open{' '}
            <strong>Import CSV</strong>, choose the file and select <strong>Preview trades</strong>{' '}
            to check for duplicates before confirming.{' '}
            {can(user, 'manage_securities') && (
              <>
                Add missing tickers in the{' '}
                <Link to={ROUTES.catalogue} state={fromGuide} className={TEXT_LINK}>
                  security catalogue
                </Link>
                .
              </>
            )}
          </>
        ) : (
          <>
            Compare buys and sells by ticker, date, quantity, price and fees. Check that each sale
            has a matching purchase earlier in the history.
          </>
        ),
    },
    {
      ...checks.prices,
      title: 'Market prices',
      path: checks.closed ? ROUTES.holdings + '?closed=1' : ROUTES.holdings,
      link: 'Open Holdings',
      details: checks.closed ? (
        <>
          Check your closed positions against your statement. Only open positions need a current
          price.
        </>
      ) : (
        <>
          In Holdings, check the dates under <strong>Market data</strong>. PortView updates closing
          prices on weekdays.{' '}
          {checks.prices.status === 'review' &&
            (can(user, 'manage_securities') ? (
              <>
                If a price stays stale or missing, verify the ticker in the{' '}
                <Link className={TEXT_LINK} state={fromGuide} to={ROUTES.catalogue}>
                  security catalogue
                </Link>
                .
              </>
            ) : (
              'If a price stays stale or missing, ask Operations to check the ticker.'
            ))}
        </>
      ),
    },
  ]
  const next = steps.findIndex((step) => step.status !== 'complete')
  const count = steps.filter((step) => step.status === 'complete').length
  const [expanded, setExpanded] = useState(next)
  const complete = next === -1

  return (
    <section
      aria-labelledby="setup-title"
      className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-6"
    >
      <div className="min-w-0 space-y-5 rounded-xl bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-center gap-4 lg:flex-col lg:items-start">
          <div
            role="progressbar"
            aria-label="Setup checks completed"
            aria-valuenow={count}
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuetext={count + ' of ' + steps.length + ' complete'}
            className="relative grid size-16 shrink-0 place-items-center text-lg font-semibold tabular-nums lg:size-24 lg:text-2xl"
          >
            <svg
              viewBox="0 0 100 100"
              aria-hidden="true"
              className="absolute inset-0 size-full -rotate-90"
              fill="none"
              strokeWidth="7"
            >
              <circle cx="50" cy="50" r="45" className="stroke-white/20" />
              <circle
                cx="50"
                cy="50"
                r="45"
                pathLength={steps.length}
                strokeDasharray={count + ' ' + steps.length}
                className="stroke-teal-300"
              />
            </svg>
            <span aria-hidden="true">{Math.round((100 * count) / steps.length)}%</span>
          </div>
          <div>
            <h2 id="setup-title" className="text-lg font-semibold">
              Portfolio setup
            </h2>
            <p role="status" className="text-sm font-medium text-teal-200">
              {count} of {steps.length} complete
            </p>
          </div>
        </div>
        <div className="space-y-2 border-t border-white/20 pt-4 text-sm leading-relaxed">
          <p className="font-semibold">
            {complete ? 'Ready to finish' : 'Next up · ' + steps[next].title}
          </p>
          <p className="text-slate-200">
            {complete
              ? 'All three checks passed. Finish to hide the welcome prompt. You can reopen this guide from Account or search.'
              : operations
                ? 'Use your broker statement to check the portfolio. Only add records that are missing.'
                : 'Review the portfolio against your broker statement. Ask Operations to add or correct records.'}
          </p>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <ol className="space-y-3">
          {steps.map(({ status, title, summary, details, path, link }, index) => {
            const done = status === 'complete'
            const review = status === 'review'
            const open = expanded === index
            const id = 'setup-step-' + index
            return (
              <li
                key={title}
                className={
                  'rounded-xl border bg-white shadow-sm ' +
                  (open ? 'border-blue-400 ring-2 ring-blue-50' : 'border-slate-200')
                }
              >
                <h3>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={id}
                    className="flex w-full items-start gap-3 rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:-outline-offset-2 sm:gap-4 sm:p-5"
                    onClick={() => setExpanded(open ? -1 : index)}
                  >
                    <span
                      aria-hidden="true"
                      className={
                        'grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold ' +
                        (done
                          ? 'bg-emerald-100 text-emerald-800'
                          : open
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600')
                      }
                    >
                      {done ? (
                        <svg
                          aria-hidden="true"
                          className="size-4"
                          viewBox="0 0 20 20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="m3 10 5 5 9-10" />
                        </svg>
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                        {title}
                        <Badge tone={done ? 'positive' : review ? 'warning' : 'neutral'}>
                          {done
                            ? 'Complete'
                            : review
                              ? 'Needs review'
                              : index === next
                                ? 'Next step'
                                : 'Pending'}
                        </Badge>
                      </span>
                      <span className={MUTED_TEXT + ' mt-1 block'}>{summary}</span>
                    </span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      className={
                        'mt-1.5 size-5 shrink-0 text-slate-500' + (open ? ' rotate-180' : '')
                      }
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m5 8 5 5 5-5" />
                    </svg>
                  </button>
                </h3>
                <div
                  id={id}
                  hidden={!open}
                  className="mx-4 border-t border-slate-200 pt-4 pb-5 text-sm leading-6 text-slate-700 sm:mr-5 sm:ml-17"
                >
                  <p>{details}</p>
                  <Link
                    to={path}
                    state={fromGuide}
                    className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 max-sm:w-full rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 sm:min-h-10"
                  >
                    {link} <span aria-hidden="true">→</span>
                  </Link>
                  {review && (
                    <Link
                      className={
                        TEXT_LINK +
                        ' mt-2 inline-flex min-h-11 items-center justify-center px-3 py-2 max-sm:w-full'
                      }
                      to={ROUTES.dataQuality}
                      state={fromGuide}
                    >
                      Review data quality
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
        {complete && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
            <p className="font-medium text-emerald-900">Your portfolio checks are complete.</p>
            <DismissWelcome
              primary
              label="Finish guide"
              onDismiss={() => navigate(ROUTES.dashboard, { replace: true })}
            />
          </div>
        )}
      </div>
    </section>
  )
}

export default SetupGuide
