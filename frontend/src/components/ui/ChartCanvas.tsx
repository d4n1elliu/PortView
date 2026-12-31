import { useEffect, useRef } from 'react'

import { initChart } from '../../lib/echarts'
import type { ChartInstance, ChartOption } from '../../lib/echarts'

const REPLACE_PREVIOUS_OPTION = { notMerge: true }

export interface ChartProps {
  /** Wrap it in useMemo, so the chart is only redrawn when the data changes. */
  option: ChartOption
  label: string
  height?: number
}

export default function ChartCanvas({ option, label, height }: ChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ChartInstance | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const chart = initChart(container)
    chartRef.current = chart
    const observer = new ResizeObserver(() => {
      // The initial notification can cancel ECharts' line draw even when the size is unchanged.
      if (
        chart.getWidth() !== container.clientWidth ||
        chart.getHeight() !== container.clientHeight
      ) {
        chart.resize()
      }
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    function draw() {
      const next = motion?.matches ? { ...option, animation: false } : option
      chartRef.current?.setOption(next, REPLACE_PREVIOUS_OPTION)
    }
    draw()
    motion?.addEventListener('change', draw)
    return () => motion?.removeEventListener('change', draw)
  }, [option])

  return <div ref={containerRef} role="img" aria-label={label} style={{ height }} />
}
