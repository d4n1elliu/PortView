import { startTransition, useCallback, useMemo, useState } from 'react'
import { useLocation } from 'react-router'

import { DEFAULT_CURRENCY } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useCurrencyParam } from '../../hooks/useCurrencyParam'
import { useTableLayout } from '../../hooks/useTableLayout'
import { useToday } from '../../hooks/useToday'
import { nextSort, type SortBy } from '../../lib/sorting'
import { reviewTarget } from '../dataQuality/review'
import {
  getCashHistory,
  listCash,
  type CashFilters,
  type CashHistory,
  type CashPage,
  type CashSort,
} from './api'

export const CASH_VIEWS = ['Activity', 'Balance history', 'Import history'] as const
type CashView = (typeof CASH_VIEWS)[number]
type Destination =
  | { view: 'Activity'; backToHistory?: CashFilters }
  | { view: 'Balance history'; selectedDay?: string }
  | { view: 'Import history' }
type Change = 'record' | 'void' | 'batch'

export const ALL_CASH: CashFilters = { currency: '', asOf: '', dateFrom: '', kind: '' }
const dateOrder: SortBy<CashSort> = { key: 'effective_date', direction: 'descending' }

export function useCash() {
  const today = useToday()
  const { state: origin } = useLocation()
  const [destination, navigate] = useState<Destination>({ view: 'Activity' })
  const { view } = destination
  const [currency, setCurrency] = useCurrencyParam('')
  const [range, setRange] = useState(() => ({
    dateFrom: '',
    asOf: reviewTarget(origin).cashDate ?? '',
    kind: '' as CashFilters['kind'],
  }))
  const filters = useMemo(() => ({ ...range, currency }), [range, currency])
  const [sort, setSort] = useState(dateOrder)
  const [offset, setOffset] = useState(0)
  const [layout, setLayout] = useTableLayout()
  const [notice, setNotice] = useState<{ change: Change; message: string }>()
  const history = view === 'Balance history'
  const invalidRange =
    filters.asOf > today
      ? 'Choose a date on or before today.'
      : filters.dateFrom > (filters.asOf || today)
        ? 'Choose a start date on or before the end date.'
        : ''
  const load = useCallback(
    (signal: AbortSignal) => {
      if (invalidRange) return Promise.resolve(null)
      if (history) return getCashHistory(filters, signal)
      return listCash(filters, sort, offset, signal)
    },
    [filters, history, invalidRange, offset, sort],
  )
  const { state, reload, isRefreshing } = useApiQuery<CashPage | CashHistory | null>(load, {
    keepPreviousData: true,
  })
  const data = state.status === 'loaded' && !invalidRange ? state.data : null
  const page = !history && data && 'items' in data ? data : undefined
  const report = history && data && 'points' in data ? data : undefined
  const currencies = data?.currencies ?? [currency || DEFAULT_CURRENCY]
  const unknownCurrency = !!currency && !!data && !currencies.includes(currency)

  function setView(next: CashView) {
    if (next !== view) navigate({ view: next })
  }

  function filter(changes: Partial<CashFilters>, next?: Destination) {
    const { currency: code = currency || report?.closing.currency, ...rest } = changes
    const changeCurrency = code !== undefined && code !== currency
    function apply() {
      if (changeCurrency) setCurrency(code)
      navigate(next ?? { view })
      if (next?.view === 'Activity') setSort(dateOrder)
      setRange((previous) => ({ ...previous, ...rest }))
      setOffset(0)
      setNotice(undefined)
    }
    if (changeCurrency) startTransition(apply)
    else apply()
  }

  function sortBy(key: CashSort) {
    setOffset(0)
    setSort(nextSort(sort, key))
  }

  function refresh(change: Change, message: string, code = '') {
    startTransition(() => {
      if (change === 'void') setOffset(0)
      else filter({ ...ALL_CASH, currency: code }, { view: 'Activity' })
      setNotice({ change, message })
      reload()
    })
  }

  return {
    ...destination,
    setView,
    filters,
    filter,
    sort,
    sortBy,
    layout,
    setLayout,
    setOffset,
    notice,
    setNotice,
    refresh,
    today,
    currencies,
    unknownCurrency,
    page,
    report,
    isRefreshing,
    reload,
    invalidRange,
    error: state.status === 'error' ? state.message : undefined,
  }
}

export type Cash = ReturnType<typeof useCash>
