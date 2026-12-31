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
import harbour from '../features/landing/sydney-harbour.svg'
import { usePublicMotion } from '../features/landing/usePublicMotion'
import { usePageTitle } from '../hooks/usePageTitle'
import PublicHomeLink from '../layouts/PublicHomeLink'
import SiteFooter from '../layouts/SiteFooter'
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatProfit,
  formatSignedPercent,
} from '../lib/format'
import { BUTTON_BASE, HEADER_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

const panels = 'grid gap-5 @min-[58rem]/demo:grid-cols-[minmax(0,10fr)_minmax(0,9fr)]'

function DemoHeader() {
  const { state } = useLocation()
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <PublicHomeLink className="text-lg font-bold sm:text-xl" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-900">
            <svg
              aria-hidden="true"
              className="size-3.5"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <rect x="4" y="8" width="12" height="9" rx="2" />
              <path d="M6.5 8V6a3.5 3.5 0 0 1 7 0v2M10 11v3" />
            </svg>
            Read-only demo
          </span>
        </div>
        <nav aria-label="Account" className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>a]:grow">
          <Link to={ROUTES.login} state={state} className={HEADER_LINK + ' public-action'}>
            Sign in
          </Link>
          <Link
            to={ROUTES.createAccount}
            state={{ destination: state }}
            className={
              BUTTON_BASE +
              ' public-action min-h-10 bg-slate-900 px-3 py-2 text-center text-white hover:bg-slate-700 max-sm:min-h-11'
            }
          >
            Create account <ActionIcon name="right" className="public-arrow" />
          </Link>
        </nav>
      </div>
    </header>
  )
}

function DemoSummary() {
  return (
    <section aria-label="Portfolio summary" className={panels}>
      <div
        data-reveal
        className="relative isolate flex min-w-0 flex-col justify-between gap-5 overflow-hidden rounded-xl bg-linear-to-br from-[#08162e] via-[#10274d] to-[#174b8e] p-[min(1.25rem,6vw)] text-white shadow-sm [--delay:50ms] sm:px-7 sm:py-6"
      >
        <img
          alt=""
          src={harbour}
          width="1600"
          height="264"
          className="public-harbour pointer-events-none absolute right-0 bottom-0 -z-10 w-[130%] max-w-none mask-l-from-10% opacity-25"
        />
        <div>
          <p className="text-sm font-medium text-blue-100">Portfolio value (AUD)</p>
          <p className="public-figure mt-1 text-[clamp(1rem,11cqi,2.125rem)] leading-tight font-semibold tracking-tight tabular-nums @min-[30rem]/demo:text-[2.75rem]">
            {formatCurrency(total)}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="public-figure inline-flex items-center gap-1 rounded-md bg-teal-300/10 px-2 py-1 font-semibold text-teal-200">
              <ActionIcon name="up" className="rotate-45" />
              {formatProfit(total - deposits)} ({formatSignedPercent(total / deposits - 1)})
            </span>
            <span className="text-blue-100">over 1 year</span>
          </p>
        </div>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-3 border-t border-white/20 pt-4">
          {(
            [
              ['Cash balance', cash],
              ['Net deposits', deposits],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-blue-100">{label}</dt>
              <dd className="public-figure mt-1 font-semibold tabular-nums sm:text-xl">
                {formatCurrency(value)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div
        data-reveal
        className="demo-mix grid min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] [--delay:105ms]"
      >
        <PortfolioMix
          standalone
          currency="AUD"
          holdings={holdings}
          cash={cash}
          total={total}
          linkTickers={false}
        />
      </div>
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
      <p
        role="status"
        className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm tabular-nums"
      >
        <span key={period} className="public-figure text-base font-semibold text-emerald-700">
          {formatProfit(change)} ({formatSignedPercent(fraction)})
        </span>
        <span className="text-slate-600">since {formatDate(dates[0])}</span>
      </p>
      <TimeSeriesChart
        label={'Portfolio value in AUD over ' + period}
        dates={dates}
        lines={[{ name: 'Portfolio value', colour: '#2066ed', values, shade: 'below' }]}
        monthlyOverview
        fitValueAxis
        formatValue={(value) => formatCurrency(value)}
        formatAxisValue={(value) => formatCompactCurrency(value)}
      />
    </Card>
  )
}

export default function DemoPage() {
  const page = usePublicMotion()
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
    <div ref={page} className="public-page flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <DemoHeader />
      <main className="@container/demo mx-auto w-full max-w-7xl flex-1 space-y-5 px-[min(1rem,5vw)] py-6 wrap-anywhere sm:px-8 sm:py-8">
        <div className="public-enter flex flex-wrap items-center justify-between gap-2">
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight focus:outline-none sm:text-3xl"
          >
            Demo portfolio
          </h1>
          <Button
            variant="secondary"
            className="public-action @min-[58rem]/demo:hidden"
            onClick={jumpToHoldings}
          >
            <span>
              <span className="@max-[21rem]/demo:sr-only">Jump to </span>Holdings
            </span>
            <ActionIcon name="down" />
          </Button>
          <p className="flex items-center gap-2 text-sm text-slate-600 @max-[58rem]/demo:w-full">
            <svg
              aria-hidden="true"
              className="size-4 shrink-0"
              fill="none"
              viewBox="0 0 20 20"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <rect x="2.5" y="4" width="15" height="13.5" rx="2" />
              <path d="M6 2v4m8-4v4M3 8.5h14" />
            </svg>
            <span>
              Fictional data as at{' '}
              <time dateTime={asOf} className="font-medium text-slate-800">
                {formatDate(asOf)}
              </time>
            </span>
          </p>
        </div>
        <DemoSummary />
        <div className={panels}>
          <div data-reveal className="grid min-w-0 [--delay:150ms]">
            <DemoHistory />
          </div>
          <div
            data-reveal
            ref={holdingsSection}
            role="group"
            aria-label="Holdings"
            tabIndex={-1}
            className="grid min-w-0 scroll-mt-5 rounded-xl [--delay:195ms]"
          >
            <DemoHoldings />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
