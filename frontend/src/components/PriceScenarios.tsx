import type { AllocationReport } from '../api/allocation'
import {
  formatCurrency,
  formatDate,
  formatPoints,
  formatProfit,
  formatQuantity,
} from '../lib/format'
import { comparePrices, scenarioBase, validMove } from '../lib/priceScenarios'
import type { PriceMove, Scenario } from '../lib/priceScenarios'
import { profitColour } from '../lib/profit'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import Alert from './ui/Alert'
import Button from './ui/Button'
import Card from './ui/Card'
import TickerLink from './TickerLink'

interface Props {
  report: AllocationReport
  scenario: Scenario
  onChange: (next: Scenario) => void
}

function MoveInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 items-center justify-between gap-3 text-sm font-medium">
      <span className="wrap-anywhere">{label} (%)</span>
      <input
        className={TEXT_INPUT + ' max-w-28 text-right tabular-nums aria-invalid:border-red-500'}
        type="number"
        required
        min="-100"
        max="100"
        step="0.01"
        value={value}
        aria-invalid={!validMove(value)}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function moveLabel(change: string | number) {
  return (Number(change) > 0 ? '+' : '') + formatQuantity(change) + '%'
}

function Impact({
  amount,
  maximum,
  currency,
  label,
}: {
  amount: bigint
  maximum: number
  currency: string
  label: string
}) {
  const width = maximum ? (Math.abs(Number(amount)) / maximum) * 100 : 0
  return (
    <div className="min-w-0 text-right wrap-anywhere">
      <span className="block text-xs text-slate-500 sm:sr-only">{label} </span>
      <span className={'font-medium ' + profitColour(Number(amount))}>
        {formatProfit(Number(amount) / 100, currency)}
      </span>
      <div aria-hidden="true" className="mt-1.5 h-1.5 rounded-full bg-slate-100">
        <div
          className={'h-full rounded-full ' + (amount < 0n ? 'bg-red-500' : 'bg-emerald-600')}
          style={{ width: width + '%' }}
        />
      </div>
    </div>
  )
}

function Results({
  result,
  total,
  currency,
}: {
  result: NonNullable<ReturnType<typeof comparePrices>>
  total: bigint
  currency: string
}) {
  const { current, projected, rows } = result
  const maximum = rows.reduce(
    (max, row) => Math.max(max, Math.abs(Number(row.before)), Math.abs(Number(row.after))),
    0,
  )
  const difference = projected === null ? null : projected - current
  function summary(label: string, change: bigint) {
    const percent = Number(((Number(change) / Number(total)) * 100).toFixed(2))
    return (
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <dt className="text-slate-600">{label}</dt>
        <dd className="text-xl font-semibold">
          {formatCurrency(Number(total + change) / 100, currency)}
        </dd>
        <dd className={profitColour(Number(change))}>
          {formatProfit(Number(change) / 100, currency)} · {moveLabel(percent)}
        </dd>
      </div>
    )
  }

  return (
    <div className="space-y-5 text-sm tabular-nums">
      <dl
        aria-label="Scenario results"
        aria-live="polite"
        className="grid gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-3"
      >
        {summary('Current portfolio', current)}
        {projected !== null && summary('After rebalance', projected)}
        {difference !== null && (
          <div className="min-w-0 space-y-1 wrap-anywhere">
            <dt className="text-slate-600">Difference after rebalancing</dt>
            <dd className={'text-xl font-semibold ' + profitColour(Number(difference))}>
              {formatProfit(Number(difference) / 100, currency)}
            </dd>
            <dd>{formatPoints(Number(difference) / Number(total))}</dd>
          </div>
        )}
        {projected === null && (
          <div className="self-center text-slate-600 sm:col-span-2">
            <dt className="font-medium text-slate-900">Compare a rebalance</dt>
            <dd>
              Use <strong>Preview targets</strong> to test a different allocation under the same
              price changes.
            </dd>
          </div>
        )}
      </dl>
      <div>
        <h3 className="font-semibold">Impact by holding</h3>
        <p className={MUTED_TEXT}>Bars show the size of each gain or loss on the same scale.</p>
        <div
          className={
            'mt-3 hidden gap-4 border-b border-slate-200 pb-2 text-right text-xs text-slate-500 sm:grid ' +
            (projected === null ? 'sm:grid-cols-3' : 'sm:grid-cols-4')
          }
          aria-hidden="true"
        >
          <span className="text-left">Holding</span>
          <span>Price change</span>
          <span>Current impact</span>
          {projected !== null && <span>Rebalanced impact</span>}
        </div>
        <ul aria-label="Impact by holding" className="divide-y divide-slate-100">
          {rows.map(({ ticker, sector, move, before, after }) => (
            <li
              key={ticker}
              className={
                'grid grid-cols-2 items-center gap-3 py-3 sm:gap-4 ' +
                (projected === null ? 'sm:grid-cols-3' : 'sm:grid-cols-4')
              }
            >
              <div className="min-w-0 wrap-anywhere">
                <TickerLink ticker={ticker} />
                <p className="text-xs text-slate-500">{sector}</p>
              </div>
              <div className="text-right">
                <span className="sr-only">Price change </span>
                {moveLabel(move)}
              </div>
              <Impact
                label="Current impact"
                amount={before}
                maximum={maximum}
                currency={currency}
              />
              {projected !== null && (
                <Impact
                  label="Rebalanced impact"
                  amount={after}
                  maximum={maximum}
                  currency={currency}
                />
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default function PriceScenarios({ report, scenario, onChange }: Props) {
  const base = scenarioBase(report)
  if (!base)
    return (
      <Alert variant="warning">
        Price scenarios need current prices and a complete allocation. Review any warnings and
        refresh the page.
      </Alert>
    )
  if (!base.positions.length)
    return (
      <Alert variant="info">
        This portfolio holds only cash. Preview a target holding to test a price change.
      </Alert>
    )

  const sectors = new Set(base.positions.flatMap((row) => (row.sector ? [row.sector] : [])))
  const tickers = new Set(base.positions.map((row) => row.ticker))
  const market = scenario.market
  const overrides = scenario.overrides.filter(({ scope, name }) =>
    (scope === 'Sector' ? sectors : tickers).has(name),
  )
  const result = comparePrices(base, { market, overrides })
  const choices: PriceMove[] = []
  for (const name of [...sectors].sort()) choices.push({ scope: 'Sector', name, change: '0' })
  for (const name of tickers) choices.push({ scope: 'Holding', name, change: '0' })
  const available = choices.filter(
    (item) => !overrides.some(({ scope, name }) => scope === item.scope && name === item.name),
  )

  return (
    <Card title="Price scenarios" aside={report.plan.currency + ' · ' + formatDate(report.as_of)}>
      <div className="space-y-5">
        <p className="text-sm text-slate-600">
          Test a one-off change in closing prices. Cash stays fixed in each portfolio. These changes
          are private and never place trades or update targets.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <MoveInput
              label="Market change"
              value={market}
              onChange={(value) => onChange({ market: value, overrides })}
            />
            <div
              className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-sm"
              role="group"
              aria-label="Market presets"
            >
              {[-20, -10, 0, 10].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={
                    'rounded-md px-3 py-1.5 font-medium aria-pressed:bg-white aria-pressed:shadow-sm ' +
                    FOCUS_OUTLINE
                  }
                  aria-pressed={validMove(market) && Number(market) === value}
                  onClick={() => onChange({ market: String(value), overrides })}
                >
                  {moveLabel(value)}
                </button>
              ))}
            </div>
          </div>
          <Button variant="secondary" onClick={() => onChange({ market: '0', overrides: [] })}>
            Reset scenario
          </Button>
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              className={TEXT_INPUT + ' max-w-xs'}
              aria-label="Add a sector or holding"
              value=""
              disabled={available.length === 0}
              onChange={(event) =>
                onChange({
                  market,
                  overrides: [...overrides, available[Number(event.target.value)]],
                })
              }
            >
              <option disabled value="">
                Add a sector or holding…
              </option>
              {available.map(({ scope, name }, index) => (
                <option key={scope + name} value={index}>
                  {scope} · {name}
                </option>
              ))}
            </select>
            <p className={MUTED_TEXT + ' flex-1 basis-64'}>
              A sector change replaces the market change. A holding change takes priority over both.
            </p>
          </div>
          {overrides.map((move) => (
            <div className="flex flex-wrap items-center gap-3" key={move.scope + move.name}>
              <MoveInput
                label={move.scope + ' · ' + move.name}
                value={move.change}
                onChange={(change) =>
                  onChange({
                    market,
                    overrides: overrides.map((item) =>
                      item === move ? { ...move, change } : item,
                    ),
                  })
                }
              />
              <button
                type="button"
                className={TEXT_LINK + ' text-sm'}
                aria-label={'Remove ' + move.scope + ' ' + move.name}
                onClick={() =>
                  onChange({ market, overrides: overrides.filter((item) => item !== move) })
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        {result ? (
          <Results result={result} total={base.total} currency={report.plan.currency} />
        ) : (
          <Alert variant="error">
            Enter each price change from −100% to +100% with up to two decimal places.
          </Alert>
        )}
        <p className={MUTED_TEXT}>
          Hypothetical values include cash and exclude fees, tax and income.
          {base.hasPreview &&
            ' The rebalance uses the previewed trades at current prices before applying the changes.'}
        </p>
      </div>
    </Card>
  )
}
