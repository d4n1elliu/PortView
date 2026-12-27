import type { AllocationReport } from '../../api/allocation'
import TickerLink from '../../components/TickerLink'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import TrashIcon from '../../components/ui/TrashIcon'
import {
  formatCurrency,
  formatDate,
  formatPoints,
  formatProfit,
  formatQuantity,
} from '../../lib/format'
import { comparePrices, validMove } from '../../lib/priceScenarios'
import type { PriceMove, Scenario, scenarioBase } from '../../lib/priceScenarios'
import { profitColour } from '../../lib/profit'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'

interface Props {
  report: AllocationReport
  base: ReturnType<typeof scenarioBase>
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
    <label className="flex min-w-0 flex-1 items-center justify-between gap-2 text-sm font-medium">
      <span className="wrap-anywhere">{label} (%)</span>
      <input
        className={
          TEXT_INPUT + ' max-w-24 shrink-0 text-right tabular-nums aria-invalid:border-red-500'
        }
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
      <div className="min-w-0 space-y-1 bg-slate-50 p-3 wrap-anywhere sm:p-4">
        <dt className="text-xs font-medium text-slate-600">{label}</dt>
        <dd className="text-lg font-semibold sm:text-xl">
          {formatCurrency(Number(total + change) / 100, currency)}
        </dd>
        <dd className={'text-xs font-medium sm:text-sm ' + profitColour(Number(change))}>
          {formatProfit(Number(change) / 100, currency)} · {moveLabel(percent)}
        </dd>
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-5 text-sm tabular-nums">
      <dl
        aria-label="Scenario results"
        aria-live="polite"
        className="grid gap-px overflow-hidden rounded-lg bg-slate-200 ring-1 ring-slate-200 min-[23rem]:grid-cols-2 sm:grid-cols-3"
      >
        {summary('Current portfolio', current)}
        {projected !== null && summary('After rebalance', projected)}
        {difference !== null && (
          <div className="min-w-0 space-y-1 bg-blue-50 p-3 wrap-anywhere max-sm:col-span-full sm:p-4">
            <dt className="text-xs font-medium text-slate-600">Difference after rebalancing</dt>
            <dd className={'text-lg font-semibold sm:text-xl ' + profitColour(Number(difference))}>
              {formatProfit(Number(difference) / 100, currency)}
            </dd>
            <dd className="text-xs font-medium sm:text-sm">
              {formatPoints(Number(difference) / Number(total))}
            </dd>
          </div>
        )}
        {projected === null && (
          <div className="flex flex-col justify-center bg-blue-50 p-3 text-slate-600 sm:col-span-2 sm:p-4">
            <dt className="font-medium text-slate-900">Compare a rebalance</dt>
            <dd>
              Use <strong>Preview targets</strong> to test a different allocation under the same
              price changes.
            </dd>
          </div>
        )}
      </dl>
      <div>
        <h3 className="text-base font-semibold">Impact by holding</h3>
        <p className="mt-1 text-xs text-slate-600">
          Bars compare gains and losses on the same scale.
        </p>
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
              <div className="min-w-0 wrap-anywhere [&_a]:font-semibold [&_a]:text-blue-800">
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

export default function PriceScenarios({ report, base, scenario, onChange }: Props) {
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
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-lg font-semibold">Price scenarios</h2>
          <span className="text-xs text-slate-600">
            {report.plan.currency} · {formatDate(report.as_of)}
          </span>
        </div>
        <Button variant="secondary" onClick={() => onChange({ market: '0', overrides: [] })}>
          Reset scenario
        </Button>
      </div>
      <div className="grid items-start gap-5 p-4 sm:p-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <div className="space-y-3">
            <MoveInput
              label="Market change"
              value={market}
              onChange={(value) => onChange({ market: value, overrides })}
            />
            <div
              className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 text-sm"
              role="group"
              aria-label="Market presets"
            >
              {[-20, -10, 0, 10].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={
                    'rounded-md py-1.5 font-medium text-slate-600 hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm max-sm:min-h-11 ' +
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
          <div className="space-y-2 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold">Custom changes</h3>
            <p className="text-xs text-slate-600">
              A sector change replaces the market change. A holding change takes priority over both.
            </p>
            <select
              className={TEXT_INPUT}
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
          </div>
          {overrides.map((move) => (
            <div className="flex items-center gap-1.5" key={move.scope + move.name}>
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
                className="grid size-11 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-700 sm:size-10"
                aria-label={'Remove ' + move.scope + ' ' + move.name}
                onClick={() =>
                  onChange({ market, overrides: overrides.filter((item) => item !== move) })
                }
              >
                <TrashIcon />
              </button>
            </div>
          ))}
          <p className={MUTED_TEXT + ' border-t border-slate-200 pt-3'}>
            Price changes stay private. They never place trades or update targets.
          </p>
        </div>
        {result ? (
          <Results result={result} total={base.total} currency={report.plan.currency} />
        ) : (
          <Alert variant="error">
            Enter each price change from −100% to +100% with up to two decimal places.
          </Alert>
        )}
      </div>
      <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-6">
        Cash stays fixed. Estimates exclude fees, tax and income.
        {base.hasPreview &&
          ' The rebalance uses the previewed trades at current prices before applying the changes.'}
      </p>
    </section>
  )
}
