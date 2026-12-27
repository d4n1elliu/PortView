import { useState } from 'react'

import type { AllocationReport } from '../../api/allocation'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { formatCount, formatCurrency, formatDate, NO_VALUE } from '../../lib/format'
import { sumMoney } from '../../lib/holdings'
import { mixSlices, percent, type MixView, type Position } from './weights'

interface Props {
  report: AllocationReport
  positions: Position[]
}

function PortfolioMix({ report, positions }: Props) {
  const [selected, setSelected] = useState<MixView>('Current')
  const [active, setActive] = useState('')
  const [hovered, setHovered] = useState('')
  const views: MixView[] = ['Current']
  if (positions.some((row) => row.target_pct !== null)) views.push('Target')
  if (report.simulation) views.push('Projected')
  const view = views.includes(selected) ? selected : 'Current'
  const total = view === 'Target' ? 100 : Number(report.total_value)
  const slices = mixSlices(positions, view, total)
  const highlight = slices.find((slice) => slice.name === (hovered || active))
  const cash = slices.at(-1)

  function toggle(name: string) {
    setActive(name === active ? '' : name)
  }

  return (
    <div className="flex min-w-0 flex-col justify-center gap-3 px-4 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Portfolio mix</h2>
        {views.length > 1 && (
          <ViewSwitch label="Portfolio mix" options={views} value={view} onChange={setSelected} />
        )}
      </div>
      {cash ? (
        <div className="flex items-center gap-3 sm:gap-7">
          <div className="relative grid size-24 shrink-0 place-items-center min-[23rem]:size-28 sm:size-36">
            <svg
              aria-hidden="true"
              viewBox="0 0 120 120"
              className="absolute inset-0 size-full -rotate-90"
              fill="none"
              stroke="currentColor"
              strokeWidth="14"
            >
              {slices.map(({ name, colour, amount }, index) => {
                const before = slices.slice(0, index).reduce((sum, slice) => sum + slice.amount, 0)
                return (
                  <circle
                    key={name}
                    cx="60"
                    cy="60"
                    r="50"
                    pathLength="100"
                    strokeDasharray={(100 * amount) / total + ' 100'}
                    strokeDashoffset={(-100 * before) / total}
                    className={'cursor-pointer ' + colour}
                    opacity={highlight && highlight.name !== name ? 0.35 : 1}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(name)}
                    onPointerLeave={() => setHovered('')}
                    onClick={() => toggle(name)}
                  />
                )
              })}
            </svg>
            <div className="pointer-events-none relative w-2/3 text-center">
              <p className="text-sm font-semibold tracking-tight tabular-nums min-[23rem]:text-base sm:text-2xl">
                {percent(highlight?.weight ?? 100 - cash.weight)}
              </p>
              <p className="text-xs wrap-anywhere text-slate-600">
                {highlight?.name ?? 'Invested'}
              </p>
            </div>
          </div>
          <div
            role="group"
            aria-label={view + ' weights'}
            className="min-w-0 flex-1 divide-y divide-slate-100 text-sm tabular-nums"
          >
            {slices.map(({ name, colour, weight, amount }) => (
              <button
                key={name}
                type="button"
                className="flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded px-1 py-1 text-left hover:bg-slate-50 aria-pressed:bg-blue-50 sm:gap-2 sm:px-2"
                aria-pressed={active === name}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(name)}
                onPointerLeave={() => setHovered('')}
                onClick={() => toggle(name)}
              >
                <span
                  aria-hidden="true"
                  className={'size-2.5 shrink-0 rounded-full bg-current ' + colour}
                />
                <span className="mr-auto font-medium wrap-anywhere">{name}</span>
                {view !== 'Target' && (
                  <span className="hidden min-w-0 text-right wrap-anywhere text-slate-600 sm:block">
                    {formatCurrency(amount, report.plan.currency)}
                  </span>
                )}
                <span className="shrink-0 text-right font-semibold sm:w-17">{percent(weight)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-600">
          {report.total_value === null
            ? 'Current weights need a complete cash balance and prices for every holding.'
            : 'Add funds to see how your portfolio is allocated.'}
        </p>
      )}
    </div>
  )
}

export default function AllocationSummary({ report, positions }: Props) {
  const { total_value, plan, as_of } = report
  const holdings = positions.filter((row) => row.ticker !== null && Number(row.quantity) > 0)
  const cash = positions.find((row) => row.ticker === null)
  const invested = holdings.some((row) => row.value === null)
    ? null
    : sumMoney(holdings.map((row) => row.value!))
  const money = (value: string | number | null) =>
    value === null ? NO_VALUE : formatCurrency(value, plan.currency)

  return (
    <section
      aria-label={plan.currency + ' allocation summary'}
      className="grid min-w-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 max-sm:mb-4 lg:grid-cols-[5fr_7fr]"
    >
      <div className="flex min-w-0 flex-col justify-between gap-4 bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 px-5 py-4 text-white tabular-nums wrap-anywhere sm:px-7 sm:py-6">
        <dl>
          <dt className="text-sm font-medium text-slate-200">Portfolio value ({plan.currency})</dt>
          <dd className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-[2.5rem] lg:leading-tight">
            {money(total_value)}
          </dd>
        </dl>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
          <time dateTime={as_of}>As of {formatDate(as_of)}</time>
          {holdings.some((row) => row.price_status === 'stale') && (
            <span className="text-amber-200">Includes stale prices</span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-white/20 pt-3 text-sm text-slate-300 sm:pt-4">
          <div>
            <dt>{formatCount(holdings.length, 'holding', 'holdings')}</dt>
            <dd className="mt-1 text-base font-semibold text-white sm:text-xl">
              {money(invested)}
            </dd>
          </div>
          <div>
            <dt>Cash balance</dt>
            <dd className="mt-1 text-base font-semibold text-white sm:text-xl">
              {money(cash?.value ?? null)}
            </dd>
          </div>
        </dl>
      </div>
      <PortfolioMix report={report} positions={positions} />
    </section>
  )
}
