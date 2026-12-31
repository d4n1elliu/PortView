import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { listHoldings } from '../../api/holdings'
import type { User } from '../../api/types'
import ActionIcon from '../../components/ui/ActionIcon'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { allPositionsClosed } from '../../lib/holdings'
import { can } from '../../lib/roles'
import { BUTTON_BASE, HEADER_LINK, MUTED_TEXT, SUMMARY_BACKGROUND } from '../../lib/styles'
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
  const manageSecurities = can(user, 'manage_securities')
  const steps = [
    {
      ...checks.cash,
      title: 'Opening cash',
      path: ROUTES.cash,
      link: 'Open Cash',
      catalogue: false,
      details:
        operations && checks.cash.status !== 'complete' ? (
          <>
            Choose <strong>Record transfer</strong>, then <strong>Deposit</strong>.{' '}
            {checks.cash.status === 'pending'
              ? 'Try $1,000 AUD on or before your first trade.'
              : 'Add only missing deposits using the original date, currency and amount.'}{' '}
            For a file, choose <strong>Import CSV</strong>.
          </>
        ) : (
          <>
            In Cash, select <strong>Transfers only</strong>. Check the date and amount of each
            deposit against your sample records.
          </>
        ),
    },
    {
      ...checks.trades,
      title: 'Trade history',
      path: ROUTES.trades,
      link: 'Open Trades',
      catalogue: operations && checks.trades.status !== 'complete' && manageSecurities,
      details:
        operations && checks.trades.status !== 'complete' ? (
          <>
            Choose <strong>Record trade</strong>.{' '}
            {checks.trades.status === 'pending'
              ? 'Select Buy and a ticker in your deposit currency. Use a date on or after the deposit.'
              : 'Check for missing purchases before recording a sale.'}{' '}
            For a file, choose <strong>Import CSV</strong> and select{' '}
            <strong>Preview trades</strong> to check for duplicates.
            {manageSecurities && ' Add missing tickers in the security catalogue.'}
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
      catalogue: !checks.closed && checks.prices.status === 'review' && manageSecurities,
      details: checks.closed ? (
        'Review your closed positions in Holdings. Only open positions need a current price.'
      ) : (
        <>
          In Holdings, check the dates under <strong>Market data</strong>. PortView updates closing
          prices on weekdays.{' '}
          {checks.prices.status === 'review' &&
            (manageSecurities
              ? 'If a price stays stale or missing, verify the ticker in the security catalogue.'
              : 'If a price stays stale or missing, ask Operations to check the ticker.')}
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
      className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-6"
    >
      <div
        className={
          SUMMARY_BACKGROUND + ' min-w-0 space-y-3 rounded-xl p-4 text-white sm:space-y-5 sm:p-6'
        }
      >
        <div className="flex flex-wrap items-center gap-4 lg:flex-col lg:items-start">
          <div
            role="progressbar"
            aria-label="Setup checks completed"
            aria-valuenow={count}
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuetext={count + ' of ' + steps.length + ' complete'}
            className="relative grid size-12 shrink-0 place-items-center font-semibold tabular-nums sm:size-16 sm:text-lg lg:size-24 lg:text-2xl"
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
        <div className="space-y-1 border-t border-white/20 pt-3 text-sm sm:space-y-2 sm:pt-4 sm:leading-relaxed">
          <p className="font-semibold">
            {complete ? 'Ready to finish' : 'Next up · ' + steps[next].title}
          </p>
          <p className="text-slate-200">
            {complete
              ? 'All three checks passed. Finish to hide the welcome prompt. You can reopen this guide from Account or search.'
              : operations
                ? 'Use sample data only. PortView won’t move money or place orders.'
                : 'Review the sample portfolio. Ask Operations to add or correct records.'}
          </p>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <ol className="space-y-3">
          {steps.map(({ status, title, summary, details, path, link, catalogue }, index) => {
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
                    className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left hover:bg-slate-50 focus-visible:-outline-offset-2 sm:gap-4 sm:p-5"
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
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold sm:gap-x-3">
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
                      className={'size-5 shrink-0 text-slate-500' + (open ? ' rotate-180' : '')}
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
                  className="mx-4 border-t border-slate-200 pt-3 pb-4 text-sm text-slate-700 sm:mr-5 sm:ml-17 sm:pt-4 sm:pb-5 sm:leading-6"
                >
                  <p>{details}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 max-sm:[&>a]:w-full sm:mt-4">
                    <Link
                      to={path}
                      state={fromGuide}
                      className={
                        BUTTON_BASE +
                        ' min-h-10 bg-slate-900 px-4 py-2 text-white hover:bg-slate-700 max-sm:min-h-11'
                      }
                    >
                      {link} <ActionIcon name="right" />
                    </Link>
                    {catalogue && (
                      <Link className={HEADER_LINK} to={ROUTES.catalogue} state={fromGuide}>
                        <ActionIcon name="catalogue" />
                        Security catalogue
                      </Link>
                    )}
                    {review && (
                      <Link className={HEADER_LINK} to={ROUTES.dataQuality} state={fromGuide}>
                        Review data quality
                      </Link>
                    )}
                  </div>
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
