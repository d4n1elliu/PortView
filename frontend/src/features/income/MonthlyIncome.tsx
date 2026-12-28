import { useMemo, useState } from 'react'

import Card from '../../components/ui/Card'
import Chart from '../../components/ui/Chart'
import DataTable from '../../components/ui/DataTable'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { CHART_COLOURS, CHART_EDGE_PADDING, CHART_TEXT_STYLE } from '../../lib/chartStyle'
import type { ChartOption } from '../../lib/echarts'
import { formatCompactCurrency, formatCurrency } from '../../lib/format'
import { FOCUS_OUTLINE } from '../../lib/styles'
import type { IncomeComparison, IncomeMonth, IncomeReport } from './api'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const modes = ['Compare years', 'Payment type'] as const

export default function MonthlyIncome({
  report,
  comparison,
}: {
  report: IncomeReport
  comparison: IncomeComparison
}) {
  const [mode, setMode] = useState<(typeof modes)[number]>('Compare years')
  const year = report.as_of.slice(0, 4)
  const priorYear = report.previous_as_of.slice(0, 4)
  const { currency } = comparison
  return (
    <Card
      title="Monthly income"
      aside={<ViewSwitch label="Monthly chart" options={modes} value={mode} onChange={setMode} />}
    >
      <div className="space-y-4">
        <MonthlyChart
          comparison={comparison}
          year={year}
          priorYear={priorYear}
          byType={mode === 'Payment type'}
        />
        <details className="border-t border-slate-200 pt-3 text-sm">
          <summary className={'cursor-pointer font-medium ' + FOCUS_OUTLINE}>
            Monthly figures
          </summary>
          <div className="mt-3">
            <DataTable<IncomeMonth>
              compactHeaders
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
  )
}

function MonthlyChart({
  comparison,
  year,
  priorYear,
  byType,
}: {
  comparison: IncomeComparison
  year: string
  priorYear: string
  byType: boolean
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
      legend: {
        top: 0,
        left: 0,
        itemWidth: 12,
        itemHeight: 12,
        textStyle: { color: CHART_COLOURS.mutedText },
      },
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
          name: byType ? 'Dividends' : year,
          stack: byType ? 'income' : undefined,
          barMaxWidth: 32,
          data: rows.map((m) => Number(byType ? m.dividends : m.total)),
          itemStyle: { color: CHART_COLOURS.primary, borderRadius: byType ? 0 : [3, 3, 0, 0] },
        },
        {
          type: 'bar',
          name: byType ? 'Distributions' : priorYear,
          stack: byType ? 'income' : undefined,
          barMaxWidth: 32,
          data: rows.map((m) => Number(byType ? m.distributions : m.previous_total)),
          itemStyle: {
            color: byType ? '#0d9488' : CHART_COLOURS.reference,
            borderRadius: [3, 3, 0, 0],
          },
        },
      ],
    }),
    [currency, rows, year, priorYear, byType],
  )
  return (
    <Chart
      height={260}
      option={option}
      label={
        byType
          ? 'Monthly dividends and distributions in ' + currency + ' for ' + year
          : 'Monthly net income in ' + currency + ' for ' + year + ' and ' + priorYear
      }
    />
  )
}
