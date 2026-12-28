import { useCallback, useState } from 'react'

import { useApiQuery } from '../../hooks/useApiQuery'
import { useTableLayout } from '../../hooks/useTableLayout'
import { nextSort, type SortBy } from '../../lib/sorting'
import {
  getIncomeAnalytics,
  listIncome,
  type IncomePage,
  type IncomeReport,
  type PaymentFilters,
  type PaymentSort,
} from './api'

export const INCOME_VIEWS = ['Payments', 'Analytics', 'Import history'] as const
type IncomeView = (typeof INCOME_VIEWS)[number]

export const ALL_PAYMENTS: PaymentFilters = { ticker: '', year: '', kind: '', currency: '' }

export function useIncome() {
  const [view, setView] = useState<IncomeView>('Payments')
  const [filters, setFilters] = useState(ALL_PAYMENTS)
  const [sort, setSort] = useState<SortBy<PaymentSort>>({ key: 'paid_on', direction: 'descending' })
  const [offset, setOffset] = useState(0)
  const [layout, setLayout] = useTableLayout()
  const [currency, setCurrency] = useState('')
  const load = useCallback(
    (signal: AbortSignal) => {
      if (view === 'Import history') return Promise.resolve(null)
      if (view === 'Analytics') return getIncomeAnalytics(filters.ticker, filters.year, signal)
      return listIncome(filters, sort, offset, signal)
    },
    [view, filters, sort, offset],
  )
  const { state, reload, isRefreshing } = useApiQuery<IncomePage | IncomeReport | null>(load, {
    keepPreviousData: true,
  })
  const data = state.status === 'loaded' ? state.data : null
  const page = view === 'Payments' && data && 'items' in data ? data : undefined
  const report = view === 'Analytics' && data && 'currencies' in data ? data : undefined
  const comparison =
    report?.currencies.find((c) => c.currency === currency) ?? report?.currencies[0]
  const years = (report ?? page)?.years.map(String) ?? []
  if (filters.year && !years.includes(filters.year)) years.unshift(filters.year)

  function filter(next: PaymentFilters) {
    setOffset(0)
    setFilters(next)
  }

  function sortBy(key: PaymentSort) {
    setOffset(0)
    setSort(nextSort(sort, key))
  }

  return {
    view,
    setView,
    filters,
    filter,
    years,
    sort,
    sortBy,
    layout,
    setLayout,
    setOffset,
    page,
    report,
    comparison,
    setCurrency,
    reload,
    isRefreshing,
    error: state.status === 'error' ? state.message : undefined,
  }
}

export type Income = ReturnType<typeof useIncome>
