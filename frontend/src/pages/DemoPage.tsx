import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import TimeSeriesChart from '../components/ui/TimeSeriesChart'
import ViewSwitch from '../components/ui/ViewSwitch'
import PortfolioMix from '../features/dashboard/PortfolioMix'
import DemoHoldings from '../features/demo/DemoHoldings'
import {
  asOf,
  cash,
  deposits,
  holdings,
  periods,
  total,
  valueHistory,
  type Period,
} from '../features/demo/portfolio'
import { usePageTitle } from '../hooks/usePageTitle'
import PublicHomeLink from '../layouts/PublicHomeLink'
import SiteFooter from '../layouts/SiteFooter'
import { CHART_COLOURS } from '../lib/chartStyle'
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatProfit,
  formatSignedPercent,
} from '../lib/format'
import { BUTTON_BASE, HEADER_LINK, SUMMARY_BACKGROUND } from '../lib/styles'
import { ROUTES } from '../routes'

function DemoHeader() {
  const { state } = useLocation()
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <PublicHomeLink className="text-lg font-semibold" />
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-900">
            Read-only demo
          </span>
        </div>
        <nav aria-label="Account" className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>a]:grow">
          <Link to={ROUTES.login} state={state} className={HEADER_LINK}>
            Sign in
          </Link>
          <Link
            to={ROUTES.createAccount}
            state={{ destination: state }}
            className={
              BUTTON_BASE +
              ' min-h-10 bg-slate-900 px-3 py-2 text-center text-white hover:bg-slate-700 max-sm:min-h-11'
            }
          >
            Create account <ActionIcon name="right" />
          </Link>
        </nav>
      </div>
    </header>
  )
}

function DemoSummary() {
  return (
    <section
      aria-label="Portfolio summary"
      className="grid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm @min-[58rem]/demo:grid-cols-[5fr_6fr]"
    >
      <div
        className={
          SUMMARY_BACKGROUND +
          ' flex min-w-0 flex-col justify-between gap-5 p-[min(1.25rem,6vw)] text-white tabular-nums wrap-anywhere sm:p-7'
        }
      >
        <div>
          <p className="text-sm font-medium text-slate-200">Portfolio value (AUD)</p>
          <p className="mt-1 text-[clamp(1rem,11cqi,1.875rem)] leading-tight font-semibold tracking-tight @min-[30rem]/demo:text-4xl @min-[58rem]/demo:text-[2.5rem]">
            {formatCurrency(total)}
          </p>
          <p className="mt-2 text-sm">
            <span className="font-medium text-teal-200">
              {formatProfit(total - deposits)} ({formatSignedPercent(total / deposits - 1)})
            </span>
            <span className="text-slate-300"> over 1 year</span>
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-3 border-t border-white/20 pt-4">
          {(
            [
              ['Cash balance', cash],
              ['Net deposits', deposits],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex-auto">
              <dt className="text-sm text-slate-300">{label}</dt>
              <dd className="mt-1 font-semibold sm:text-xl">{formatCurrency(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <PortfolioMix
        currency="AUD"
        holdings={holdings}
        cash={cash}
        total={total}
        linkTickers={false}
      />
    </section>
  )
}

function DemoHistory() {
  const [period, setPeriod] = useState<Period>('1 year')
  const { dates, values, change, fraction } = valueHistory(period)
  return (
    <Card
      title="Value history"
      aside={
        <ViewSwitch label="History period" options={periods} value={period} onChange={setPeriod} />
      }
    >
      <p role="status" className="mb-4 flex flex-wrap gap-x-2 gap-y-1 text-sm tabular-nums">
        <span className="font-medium text-emerald-800">
          {formatProfit(change)} ({formatSignedPercent(fraction)})
        </span>
        <span className="text-slate-600">since {formatDate(dates[0])}</span>
      </p>
      <TimeSeriesChart
        label={'Portfolio value in AUD over ' + period}
        dates={dates}
        lines={[{ name: 'Portfolio value', colour: CHART_COLOURS.primary, values, shade: 'below' }]}
        fitValueAxis
        formatValue={(value) => formatCurrency(value)}
        formatAxisValue={(value) => formatCompactCurrency(value)}
      />
    </Card>
  )
}

export default function DemoPage() {
  const heading = useRef<HTMLHeadingElement>(null)
  const holdingsSection = useRef<HTMLDivElement>(null)
  usePageTitle('Demo portfolio')
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  function jumpToHoldings() {
    holdingsSection.current?.focus({ preventScroll: true })
    holdingsSection.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <DemoHeader />
      <main className="@container/demo mx-auto w-full max-w-7xl flex-1 space-y-5 px-[min(1rem,5vw)] py-6 wrap-anywhere sm:px-8 sm:py-8">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1
              ref={heading}
              tabIndex={-1}
              className="text-2xl font-semibold tracking-tight focus:outline-none"
            >
              Demo portfolio
            </h1>
            <Button
              variant="secondary"
              className="@min-[58rem]/demo:hidden"
              onClick={jumpToHoldings}
            >
              <span>
                <span className="@max-[21rem]/demo:sr-only">Jump to </span>Holdings
              </span>
              <ActionIcon name="down" />
            </Button>
          </div>
          <p className="mt-1 text-sm text-pretty text-slate-600">
            Fictional data as at <time dateTime={asOf}>{formatDate(asOf)}</time>. Filter by{' '}
            <strong>Gainers</strong> or <strong>Losers</strong>, then open a holding to see its
            cost.
          </p>
        </div>
        <DemoSummary />
        <div className="grid gap-5 @min-[58rem]/demo:grid-cols-[minmax(0,3fr)_minmax(22rem,2fr)]">
          <DemoHistory />
          <div
            ref={holdingsSection}
            role="group"
            aria-label="Holdings"
            tabIndex={-1}
            className="grid min-w-0 scroll-mt-5 rounded-xl"
          >
            <DemoHoldings />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
