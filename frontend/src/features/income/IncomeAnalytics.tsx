import { useMemo, useState } from 'react'

import Card from '../../components/ui/Card'
import Chart from '../../components/ui/Chart'
import DataTable from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import TickerLink from '../../components/TickerLink'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { LOCALE } from '../../config'
import { CHART_COLOURS, CHART_EDGE_PADDING, CHART_TEXT_STYLE } from '../../lib/chartStyle'
import type { ChartOption } from '../../lib/echarts'
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatPercent,
  formatProfit,
  formatSignedPercent,
} from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import type {
  HoldingIncome,
  IncomeComparison,
  IncomeMonth,
  IncomeReport,
  SectorIncome,
} from './api'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const yieldFormat = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

interface Props {
  report: IncomeReport
  preferredCurrency: string
  onCurrencyChange: (currency: string) => void
}

export default function IncomeAnalytics({ report, preferredCurrency, onCurrencyChange }: Props) {
  const comparison =
    report.currencies.find((c) => c.currency === preferredCurrency) ?? report.currencies[0]
  const year = report.as_of.slice(0, 4)
  const priorYear = report.previous_as_of.slice(0, 4)
  const { currency, total, previous_total, change, change_fraction, dividends, distributions } =
    comparison
  return (
    <>
      <Card
        title="Monthly income"
        aside={
          report.currencies.length === 1 ? (
            currency
          ) : (
            <select
              aria-label="Income currency"
              value={currency}
              className={TEXT_INPUT + ' ' + FOCUS_OUTLINE}
              onChange={(e) => onCurrencyChange(e.target.value)}
            >
              {report.currencies.map((c) => (
                <option key={c.currency}>{c.currency}</option>
              ))}
            </select>
          )
        }
      >
        <div className="space-y-5">
          <dl className="grid gap-4 border-y border-slate-100 py-4 text-sm text-slate-600 tabular-nums sm:grid-cols-3">
            <div>
              <dt>1 Jan – {formatDate(report.as_of)}</dt>
              <dd className="mt-1 text-2xl font-semibold text-slate-900 wrap-anywhere">
                {formatCurrency(total, currency)}
              </dd>
              <dd className="mt-1 text-xs">
                Dividends {formatCurrency(dividends, currency)} · Distributions{' '}
                {formatCurrency(distributions, currency)}
              </dd>
            </div>
            <div>
              <dt>1 Jan – {formatDate(report.previous_as_of)}</dt>
              <dd className="mt-1 text-2xl font-semibold text-slate-900 wrap-anywhere">
                {formatCurrency(previous_total, currency)}
              </dd>
            </div>
            <div>
              <dt>Year-on-year change</dt>
              <dd className={'mt-1 text-2xl font-semibold wrap-anywhere ' + profitColour(change)}>
                {formatProfit(change, currency)}
              </dd>
              <dd className="mt-1 text-xs">
                {change_fraction === null
                  ? 'No recorded income in the prior period'
                  : formatSignedPercent(Number(change_fraction))}
              </dd>
            </div>
          </dl>
          <MonthlyChart comparison={comparison} year={year} priorYear={priorYear} />
          <details className="border-t border-slate-200 pt-3 text-sm">
            <summary className={'cursor-pointer font-medium ' + FOCUS_OUTLINE}>
              Monthly figures
            </summary>
            <div className="mt-3">
              <DataTable<IncomeMonth>
                label={`Monthly income in ${currency} for ${year} and ${priorYear}`}
                rows={comparison.months}
                getRowKey={(m) => m.month}
                columns={[
                  { header: 'Month', render: (m) => months[m.month - 1] },
                  {
                    header: 'Dividends',
                    align: 'right',
                    render: (m) => formatCurrency(m.dividends, currency),
                  },
                  {
                    header: 'Distributions',
                    align: 'right',
                    render: (m) => formatCurrency(m.distributions, currency),
                  },
                  {
                    header: year + ' total',
                    align: 'right',
                    render: (m) => formatCurrency(m.total, currency),
                  },
                  {
                    header: priorYear + ' total',
                    align: 'right',
                    render: (m) => formatCurrency(m.previous_total, currency),
                  },
                ]}
              />
            </div>
          </details>
        </div>
      </Card>
      {comparison.holdings.length > 0 ? (
        <IncomeSources comparison={comparison} asOf={report.as_of} />
      ) : (
        <p className={MUTED_TEXT}>
          No {currency} payments recorded from 1 Jan through {formatDate(report.as_of)}.
        </p>
      )}
    </>
  )
}

function MonthlyChart({
  comparison,
  year,
  priorYear,
}: {
  comparison: IncomeComparison
  year: string
  priorYear: string
}) {
  const { currency, months: rows } = comparison
  const option = useMemo<ChartOption>(
    () => ({
      textStyle: CHART_TEXT_STYLE,
      grid: {
        top: 40,
        bottom: CHART_EDGE_PADDING,
        left: CHART_EDGE_PADDING,
        right: CHART_EDGE_PADDING,
      },
      legend: { top: 0, left: 0, textStyle: { color: CHART_COLOURS.mutedText } },
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        valueFormatter: (value) => formatCurrency(Number(value), currency),
      },
      xAxis: {
        type: 'category',
        data: rows.map((row) => months[row.month - 1]),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: CHART_COLOURS.baseline } },
        axisLabel: { color: CHART_COLOURS.mutedText, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: CHART_COLOURS.mutedText,
          formatter: (n: number) => formatCompactCurrency(n, currency),
        },
        splitLine: { lineStyle: { color: CHART_COLOURS.gridLine } },
      },
      series: [
        {
          type: 'bar',
          name: year,
          barMaxWidth: 32,
          data: rows.map((m) => Number(m.total)),
          itemStyle: { color: CHART_COLOURS.primary, borderRadius: [3, 3, 0, 0] },
        },
        {
          type: 'bar',
          name: priorYear,
          barMaxWidth: 32,
          data: rows.map((m) => Number(m.previous_total)),
          itemStyle: { color: CHART_COLOURS.reference, borderRadius: [3, 3, 0, 0] },
        },
      ],
    }),
    [currency, rows, year, priorYear],
  )
  return (
    <Chart
      height={260}
      option={option}
      label={'Monthly net income in ' + currency + ' for ' + year + ' and ' + priorYear}
    />
  )
}

function yieldLabel(row: HoldingIncome) {
  if (row.yield_status === 'closed') return 'Closed'
  if (row.yield_status === 'traded') return 'Traded in last 12 months'
  if (row.yield_on_cost === null) return 'Check trades'
  return yieldFormat.format(Number(row.yield_on_cost))
}

function IncomeSources({ comparison, asOf }: { comparison: IncomeComparison; asOf: string }) {
  const [group, setGroup] = useState<'Holding' | 'Sector'>('Holding')
  const { currency, holdings, sectors } = comparison
  const amounts: Column<SectorIncome>[] = [
    {
      header: 'Net income',
      align: 'right',
      render: (row) => formatCurrency(row.total, currency),
      sortValue: (row) => Number(row.total),
    },
    {
      header: 'Share',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-3">
          <div
            aria-hidden="true"
            className="hidden h-2 w-24 overflow-hidden rounded bg-slate-100 md:block"
          >
            <div
              className="h-full rounded bg-blue-600"
              style={{ width: Number(row.share) * 100 + '%' }}
            />
          </div>
          <span className="w-14">{formatPercent(Number(row.share))}</span>
        </div>
      ),
    },
  ]
  return (
    <Card
      title={asOf.slice(0, 4) + ' income by ' + group.toLowerCase() + ' (' + currency + ')'}
      padded={false}
      aside={
        <ViewSwitch
          label="Group income by"
          options={['Holding', 'Sector'] as const}
          value={group}
          onChange={setGroup}
        />
      }
    >
      {group === 'Holding' ? (
        <>
          <DataTable<HoldingIncome>
            label={`Income by holding in ${currency}`}
            rows={holdings}
            getRowKey={(row) => row.ticker}
            columns={[
              {
                header: 'Holding',
                render: (row) => <TickerLink ticker={row.ticker} />,
                sortValue: (row) => row.ticker,
              },
              ...amounts,
              {
                header: 'Last 12 months',
                align: 'right',
                render: (row) => formatCurrency(row.trailing_income, currency),
                sortValue: (row) => Number(row.trailing_income),
              },
              {
                header: 'Yield on cost',
                align: 'right',
                render: yieldLabel,
                sortValue: (row) => (row.yield_on_cost === null ? null : Number(row.yield_on_cost)),
              },
            ]}
          />
          <p className={MUTED_TEXT + ' border-t border-slate-100 px-6 py-4'}>
            Yield on cost divides recorded net income for the 12 months through {formatDate(asOf)}{' '}
            by the cost of the holding, including buy fees. It requires an open position with
            complete trade history and no purchases or sales during those 12 months.
          </p>
        </>
      ) : (
        <DataTable<SectorIncome>
          label={`Income by sector in ${currency}`}
          rows={sectors}
          getRowKey={(row) => row.sector}
          columns={[
            {
              header: 'Sector',
              render: (row) => row.sector,
              sortValue: (row) => row.sector,
              className: 'wrap-anywhere',
            },
            ...amounts,
          ]}
        />
      )}
    </Card>
  )
}
