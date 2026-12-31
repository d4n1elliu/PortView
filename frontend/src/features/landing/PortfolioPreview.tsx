import { useId, useState } from 'react'

import { LOCALE } from '../../config'
import { parseDate } from '../../lib/dates'
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatProfit,
  formatSignedPercent,
} from '../../lib/format'
import { asOf, cash, periods, total, valueHistory, type Period } from '../demo/portfolio'

const shortPeriods = { '3 months': '3M', '6 months': '6M', '1 year': '1Y' }
const month = new Intl.DateTimeFormat(LOCALE, { month: 'short' })

// The preview uses the demo's half-monthly observations without loading the chart renderer.
function ValueChart({ dates, values }: Pick<ReturnType<typeof valueHistory>, 'dates' | 'values'>) {
  const fill = useId()
  const [selected, setSelected] = useState<number | null>(null)
  const [inspected, setInspected] = useState(false)
  const last = values.length - 1
  const high = Math.ceil(Math.max(...values) / 1000) * 1000
  const range = high - Math.min(...values)
  const step = range > 4000 ? 2000 : 1000
  const intervals = Math.max(1, Math.ceil(range / step))
  const x = (i: number) => (i / last) * 100
  const y = (value: number) => ((high - value) / (step * intervals)) * 100
  const line = values.map((value, i) => x(i) + ',' + y(value)).join(' ')
  const index = selected ?? last
  const reading = formatDate(dates[index]) + ' · ' + formatCurrency(values[index])

  function inspect(point: number) {
    setInspected(true)
    setSelected(point)
  }

  return (
    <div className="mt-7 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-xs text-slate-600">
      <div aria-hidden="true" className="-my-2 flex flex-col justify-between tabular-nums">
        {Array.from({ length: intervals + 1 }, (_, i) => (
          <span key={i}>{formatCompactCurrency(high - step * i, 'AUD')}</span>
        ))}
      </div>
      <div
        data-inspected={inspected || undefined}
        className="relative h-32 rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-blue-700 sm:h-40"
      >
        <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
          {Array.from({ length: intervals + 1 }, (_, i) => (
            <div key={i} className="border-t border-slate-200" />
          ))}
        </div>
        <svg
          className="preview-line absolute inset-0 size-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#3988ff" stopOpacity=".28" />
              <stop offset="1" stopColor="#3988ff" stopOpacity=".02" />
            </linearGradient>
          </defs>
          <polygon points={'0,100 ' + line + ' 100,100'} fill={'url(#' + fill + ')'} />
          <polyline
            points={line}
            fill="none"
            stroke="#2066ed"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          aria-hidden="true"
          className="preview-point absolute size-3 -translate-1/2 rounded-full border-2 border-white bg-blue-600 ring-4 ring-blue-600/15"
          style={{ left: x(index) + '%', top: y(values[index]) + '%' }}
        />
        {selected !== null && (
          <div aria-hidden="true" className="absolute inset-0">
            <span
              className="absolute inset-y-0 border-l border-dashed border-blue-600"
              style={{ left: x(index) + '%' }}
            />
            <span
              className={
                'absolute -top-2 max-w-full rounded-md bg-slate-900 px-2 py-1 text-white ' +
                (index > last / 2 ? 'left-0' : 'right-0')
              }
            >
              {reading}
            </span>
          </div>
        )}
        <input
          type="range"
          aria-label="Demo portfolio value by date"
          aria-valuetext={reading}
          min={0}
          max={last}
          value={index}
          className="absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
          onChange={(event) => inspect(event.currentTarget.valueAsNumber)}
          onFocus={() => inspect(index)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setSelected(null)
          }}
          onPointerMove={(event) => {
            if (event.pointerType !== 'mouse') return
            const { left, width } = event.currentTarget.getBoundingClientRect()
            const point = Math.round(((event.clientX - left) / width) * last)
            inspect(Math.max(0, Math.min(point, last)))
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setSelected(null)
          }}
          onBlur={() => setSelected(null)}
        />
      </div>
      <div
        aria-hidden="true"
        className="col-span-2 mt-3 flex justify-between gap-1 @min-[15rem]:col-start-2 @min-[15rem]:col-span-1"
      >
        {dates.map((date, i) => {
          const end = i === 0 || i === last
          if (!end && i % (last / 4) !== 0) return null
          return (
            <span
              key={date}
              className={end ? '' : i === last / 2 ? '@max-[15rem]:hidden' : '@max-[21rem]:hidden'}
            >
              {month.format(parseDate(date))}
              {end && ' ' + date.slice(0, 4)}
            </span>
          )
        })}
      </div>
    </div>
  )
}

export default function PortfolioPreview() {
  const [period, setPeriod] = useState<Period>('1 year')
  const { dates, values, change, fraction } = valueHistory(period)

  return (
    <section
      aria-label="Interactive demo portfolio"
      className="@container min-w-0 rounded-3xl border border-white bg-white px-[min(5vw,1.75rem)] py-[min(4vw,1.25rem)] shadow-[0_20px_60px_-18px_#16467e40,0_3px_8px_#11396409] ring-1 ring-slate-900/5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-medium text-slate-600">
          Demo<span className="@max-[18rem]:sr-only"> portfolio</span> · AUD
        </h2>
        <div
          role="group"
          aria-label="Chart period"
          className="relative isolate -mr-2 grid w-33 max-w-full grid-cols-3 text-sm font-semibold"
        >
          <span
            aria-hidden="true"
            className="preview-selection pointer-events-none absolute inset-y-2 -z-10 w-1/3 px-1"
            style={{ transform: 'translateX(' + periods.indexOf(period) * 100 + '%)' }}
          >
            <span className="block size-full rounded-lg bg-blue-100" />
          </span>
          {periods.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-label={shortPeriods[choice] + ', ' + choice}
              aria-pressed={choice === period}
              className="grid min-h-11 place-items-center rounded-lg text-slate-600 hover:text-blue-800 aria-pressed:text-blue-800"
              onClick={() => setPeriod(choice)}
            >
              {shortPeriods[choice]}
            </button>
          ))}
        </div>
      </div>
      <p className="public-figure text-[clamp(1.25rem,10cqi,2.4rem)] leading-tight font-semibold tracking-tight tabular-nums">
        <span className="sr-only">Portfolio value on {formatDate(asOf)} </span>
        {formatCurrency(total)}
      </p>
      <p role="status" className="mt-1 flex flex-wrap gap-x-2 text-sm text-slate-600">
        <span key={period} className="public-figure font-semibold text-emerald-700 tabular-nums">
          {formatProfit(change)} ({formatSignedPercent(fraction)})
        </span>
        <span>
          {formatDate(dates[0])} – {formatDate(asOf)}
        </span>
      </p>
      <ValueChart key={period} dates={dates} values={values} />
      <div
        aria-hidden="true"
        className="public-bar mt-5 flex h-1 overflow-hidden rounded-full bg-teal-500"
      >
        <span className="bg-blue-600" style={{ width: ((total - cash) / total) * 100 + '%' }} />
      </div>
      <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-3">
        {[
          { label: 'Shares', amount: total - cash, colour: 'bg-blue-600' },
          { label: 'Cash', amount: cash, colour: 'bg-teal-500' },
        ].map(({ label, amount, colour }) => (
          <div
            key={label}
            className="flex flex-col flex-wrap gap-x-2 gap-y-1 @min-[24rem]:flex-row @min-[24rem]:items-baseline"
          >
            <dt className="flex items-center gap-2 text-sm text-slate-600">
              <span className={'size-2 rounded-full ' + colour} />
              {label}
            </dt>
            <dd className="public-figure font-semibold tabular-nums">{formatCurrency(amount)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
