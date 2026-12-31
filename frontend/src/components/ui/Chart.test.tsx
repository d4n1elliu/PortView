// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import Chart from './Chart'

const initChart = vi.hoisted(() => vi.fn())
vi.mock('../../lib/echarts', () => ({ initChart }))

afterEach(() => {
  cleanup()
  initChart.mockReset()
  vi.unstubAllGlobals()
})

it.each(['viewport', 'print'])(
  'reserves space and draws the latest data on %s',
  async (trigger) => {
    let visible!: (entries: { isIntersecting: boolean }[]) => void
    const disconnect = vi.fn()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof visible) {
          visible = callback
        }
        observe = vi.fn()
        disconnect = disconnect
      },
    )
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    const chart = { setOption: vi.fn(), dispose: vi.fn() }
    initChart.mockReturnValue(chart)
    const { container, rerender } = render(<Chart label="Income" option={{}} height={180} />)
    const latest = { series: [] }
    rerender(<Chart label="Income" option={latest} height={240} />)
    act(() => visible([{ isIntersecting: false }]))
    expect(container.firstElementChild?.getAttribute('style')).toContain('240px')
    expect(initChart).not.toHaveBeenCalled()
    act(() => {
      if (trigger === 'viewport') visible([{ isIntersecting: true }])
      else window.dispatchEvent(new Event('beforeprint'))
    })
    const canvas = await screen.findByRole('img', { name: 'Income' })
    expect(canvas.style.height).toBe('240px')
    expect(chart.setOption).toHaveBeenCalledWith(latest, { notMerge: true })
    expect(disconnect).toHaveBeenCalledOnce()
  },
)

it('respects changes to reduced motion without reinitialising the chart', async () => {
  const motion = Object.assign(new EventTarget(), { matches: true })
  const query = vi.fn(() => motion)
  vi.stubGlobal('matchMedia', query)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      disconnect = vi.fn()
    },
  )
  const chart = { setOption: vi.fn(), dispose: vi.fn() }
  initChart.mockReturnValue(chart)
  const option = { animation: true, series: [] }
  const { unmount } = render(<Chart label="Income" option={option} />)
  await screen.findByRole('img')
  expect(query).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
  expect(chart.setOption).toHaveBeenLastCalledWith(
    { ...option, animation: false },
    { notMerge: true },
  )
  motion.matches = false
  motion.dispatchEvent(new Event('change'))
  expect(chart.setOption).toHaveBeenLastCalledWith(option, { notMerge: true })
  expect(initChart).toHaveBeenCalledOnce()
  unmount()
  motion.dispatchEvent(new Event('change'))
  expect(chart.setOption).toHaveBeenCalledTimes(2)
})

it('updates and disposes the lazy chart without recreating it when data changes', async () => {
  const chart = {
    setOption: vi.fn(),
    getWidth: vi.fn(() => 0),
    getHeight: vi.fn(() => 0),
    resize: vi.fn(),
    dispose: vi.fn(),
  }
  initChart.mockReturnValue(chart)
  const observe = vi.fn()
  const disconnect = vi.fn()
  let resize!: () => void
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe = observe
      disconnect = disconnect
    },
  )

  const { rerender, unmount } = render(<Chart label="Income" option={{}} height={180} />)
  const canvas = await screen.findByRole('img', { name: 'Income' })
  expect(canvas.style.height).toBe('180px')
  expect(observe).toHaveBeenCalledWith(canvas)
  resize()
  expect(chart.resize).not.toHaveBeenCalled()
  Object.defineProperty(canvas, 'clientWidth', { value: 320 })
  resize()
  expect(chart.resize).toHaveBeenCalledOnce()

  const option = { series: [] }
  rerender(<Chart label="Income" option={option} height={180} />)
  expect(initChart).toHaveBeenCalledOnce()
  expect(chart.setOption).toHaveBeenLastCalledWith(option, { notMerge: true })
  unmount()
  expect(disconnect).toHaveBeenCalledOnce()
  expect(chart.dispose).toHaveBeenCalledOnce()
})

it('keeps the surrounding data visible when a chart fails', async () => {
  initChart.mockImplementation(() => {
    throw new Error('Renderer unavailable')
  })
  render(
    <>
      <p>Income total $35</p>
      <Chart label="Monthly income" option={{}} />
    </>,
    { onCaughtError: vi.fn() },
  )
  expect(await screen.findByText(/Couldn’t load the chart for Monthly income/)).toBeTruthy()
  expect(screen.getByText('Income total $35')).toBeTruthy()
})
