import { expect, it } from 'vitest'

import type { Layout } from './api'
import { defaultCharts, move, pinnedViews, sameOrder } from './layout'

it('moves one chart without mutating the saved order', () => {
  const moved = move(defaultCharts, 1, -1)
  expect(moved[0]).toBe('performance')
  expect(defaultCharts[0]).toBe('value_history')
  expect(sameOrder(defaultCharts, moved)).toBe(false)
  expect(sameOrder(defaultCharts, move(moved, 0, 1))).toBe(true)
  expect(sameOrder(defaultCharts, defaultCharts.slice(1))).toBe(false)
})

it('keeps the first and last charts in place at the boundaries', () => {
  expect(move(defaultCharts, 0, -1)).toBe(defaultCharts)
  expect(move(defaultCharts, defaultCharts.length - 1, 1)).toBe(defaultCharts)
  expect(move([], 0, 1)).toEqual([])
})

it('uses pin order and omits shortcuts for missing views', () => {
  const views: Layout['views'] = [
    { id: 'a', name: 'Holdings review', page: 'holdings' },
    { id: 'b', name: 'Quarterly trades', page: 'trades' },
  ]
  expect(pinnedViews(views, ['b', 'deleted', 'a'])).toEqual([views[1], views[0]])
  expect(pinnedViews(views, [])).toEqual([])
})
