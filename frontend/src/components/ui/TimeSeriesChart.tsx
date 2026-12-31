import { useMemo, type ReactNode } from 'react'

import { CHART_COLOURS, CHART_EDGE_PADDING, CHART_TEXT_STYLE } from '../../lib/chartStyle'
import type { ChartOption, MarkPointComponentOption } from '../../lib/echarts'
import { formatDate, NO_VALUE } from '../../lib/format'
import Chart from './Chart'
import ChartFigures from './ChartFigures'
import type { Column } from './DataTable'

const LINE_WIDTH = 2
const HOVER_DOT_SIZE = 8
const LEGEND_HEIGHT = 40
const MARKER_SIZE = 12
const MARKER_GAP = 12
const SHORTEST_MONTH_MS = 28 * 24 * 60 * 60 * 1000

const NO_MARKERS: TimeSeriesMarker[] = []

export interface TimeSeriesLine {
  name: string
  values: (number | null)[]
  colour: string
  dashed?: boolean
  shade?: 'above' | 'below'
  step?: 'end'
}

interface TimeSeriesMarker {
  date: string
  value: number
  label: string
  colour: string
  pointsDown?: boolean
}

interface TimeSeriesChartProps {
  dates: string[]
  lines: TimeSeriesLine[]
  markers?: TimeSeriesMarker[]
  label: string
  hasDataTable?: boolean
  fitValueAxis?: boolean
  /** A single trend with monthly ticks and a highlighted closing value. */
  monthlyOverview?: boolean
  children?: ReactNode
  renderFigure?: (index: number) => ReactNode
  extraColumns?: Column<number>[]
  formatValue: (value: number) => string
  formatAxisValue: (value: number) => string
}

function TimeSeriesChart(props: TimeSeriesChartProps) {
  const {
    dates,
    lines,
    markers = NO_MARKERS,
    label,
    formatValue,
    formatAxisValue,
    fitValueAxis,
    monthlyOverview,
  } = props
  const option = useMemo(
    () =>
      timeSeriesOption(
        dates,
        lines,
        markers,
        formatValue,
        formatAxisValue,
        fitValueAxis,
        monthlyOverview,
      ),
    [dates, lines, markers, formatValue, formatAxisValue, fitValueAxis, monthlyOverview],
  )
  return (
    <>
      <Chart option={option} label={label} />
      {props.children}
      {!props.hasDataTable && (
        <ChartFigures
          key={label}
          label={label}
          count={dates.length}
          newestFirst
          renderItem={props.renderFigure}
          columns={[
            ...figureColumns(dates, lines, markers, formatValue),
            ...(props.extraColumns ?? []),
          ]}
        />
      )}
    </>
  )
}

function figureColumns(
  dates: string[],
  lines: TimeSeriesLine[],
  markers: TimeSeriesMarker[],
  formatValue: (value: number) => string,
): Column<number>[] {
  const columns: Column<number>[] = [
    { header: 'Date', className: 'whitespace-nowrap', render: (i) => formatDate(dates[i]) },
  ]
  for (const line of lines) {
    columns.push({
      header: line.name,
      align: 'right',
      render: (i) => {
        const value = line.values[i]
        return value == null || !Number.isFinite(value) ? 'Unavailable' : formatValue(value)
      },
    })
  }
  if (markers.length) {
    columns.push({
      header: 'Events',
      className: 'min-w-48',
      render: (i) =>
        markers
          .filter((marker) => marker.date === dates[i])
          .map((marker) => marker.label)
          .join(' · '),
    })
  }
  return columns
}

function timeSeriesOption(
  dates: string[],
  lines: TimeSeriesLine[],
  markers: TimeSeriesMarker[],
  formatValue: (value: number) => string,
  formatAxisValue: (value: number) => string,
  fitValueAxis = false,
  monthlyOverview = false,
): ChartOption {
  const mutedLabel = { color: CHART_COLOURS.mutedText }
  const spansYears = dates[0]?.slice(0, 4) !== dates.at(-1)?.slice(0, 4)
  const highlight = monthlyOverview && lines.length === 1 && markers.length === 0

  return {
    ...(highlight && { animationDuration: 650, animationEasing: 'cubicOut' }),
    textStyle: CHART_TEXT_STYLE,
    grid: {
      top: highlight ? 16 : LEGEND_HEIGHT,
      bottom: CHART_EDGE_PADDING,
      left: CHART_EDGE_PADDING,
      right: CHART_EDGE_PADDING,
    },
    legend: { show: !highlight, top: 0, left: 0, textStyle: mutedLabel },
    tooltip: {
      trigger: 'axis',
      textStyle: CHART_TEXT_STYLE,
      axisPointer: { lineStyle: { color: CHART_COLOURS.baseline, type: 'solid' } },
      valueFormatter: (value) =>
        value == null || !Number.isFinite(Number(value)) ? NO_VALUE : formatValue(Number(value)),
    },
    xAxis: {
      type: 'time',
      ...(highlight && { minInterval: SHORTEST_MONTH_MS }),
      axisLine: { lineStyle: { color: CHART_COLOURS.baseline } },
      axisTick: { show: false },
      axisLabel: {
        ...mutedLabel,
        hideOverlap: true,
        formatter: { year: spansYears ? '{yyyy}' : '{MMM}', month: '{MMM}' },
      },
      axisPointer: {
        label: {
          formatter: ({ seriesData }) => {
            const index = seriesData[0]?.dataIndex
            return index === undefined ? '' : formatDate(dates[index])
          },
        },
      },
    },
    yAxis: {
      type: 'value',
      scale: fitValueAxis,
      boundaryGap: fitValueAxis ? ['9%', '9%'] : undefined,
      axisLabel: { ...mutedLabel, formatter: formatAxisValue },
      splitLine: { lineStyle: { color: CHART_COLOURS.gridLine } },
    },
    series: lines.map((line, index) => ({
      type: 'line',
      name: line.name,
      data: line.values.map((value, index) => [dates[index], value ?? '-']),
      step: line.step,
      showSymbol: line.values.length === 1 || line.values.includes(null),
      symbolSize: line.values.includes(null)
        ? (_, { dataIndex }) =>
            line.values[dataIndex - 1] == null && line.values[dataIndex + 1] == null
              ? HOVER_DOT_SIZE
              : 0
        : HOVER_DOT_SIZE,
      itemStyle: { color: line.colour },
      lineStyle: {
        color: line.colour,
        width: highlight ? 3 : LINE_WIDTH,
        type: line.dashed ? 'dashed' : 'solid',
      },
      areaStyle: line.shade
        ? {
            color: highlight ? overviewFill(line.colour) : line.colour,
            opacity: highlight ? 0.24 : 0.1,
            origin: line.shade === 'below' ? 'start' : 'end',
          }
        : undefined,
      markPoint: highlight
        ? latestPoint(dates, line)
        : index === 0 && markers.length > 0
          ? markPoints(markers)
          : undefined,
    })),
  }
}

function overviewFill(colour: string) {
  return {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: colour },
      { offset: 1, color: '#fff' },
    ],
  }
}

function latestPoint(dates: string[], line: TimeSeriesLine): MarkPointComponentOption | undefined {
  const value = line.values.at(-1)
  const date = dates.at(-1)
  if (!date || value == null) return
  return {
    silent: true,
    symbol: 'circle',
    symbolSize: 10,
    label: { show: false },
    itemStyle: { color: line.colour, borderColor: '#fff', borderWidth: 2 },
    data: [{ name: line.name, coord: [date, value] }],
  }
}

function markPoints(markers: TimeSeriesMarker[]): MarkPointComponentOption {
  return {
    symbol: 'triangle',
    symbolSize: MARKER_SIZE,
    label: { show: false },
    tooltip: {
      trigger: 'item',
      formatter: '{b}',
      confine: true,
      extraCssText: 'white-space:normal;max-width:min(17rem,65vw);overflow-wrap:anywhere',
    },
    data: markers.map((marker) => ({
      name: marker.label,
      coord: [marker.date, marker.value],
      symbolRotate: marker.pointsDown ? 180 : 0,
      symbolOffset: [0, marker.pointsDown ? -MARKER_GAP : MARKER_GAP],
      itemStyle: { color: marker.colour },
    })),
  }
}

export default TimeSeriesChart
