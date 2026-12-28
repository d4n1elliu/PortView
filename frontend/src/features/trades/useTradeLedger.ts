import { useCallback, useMemo, useState } from 'react'
import { useLocation } from 'react-router'

import { listTrades, type TradeQuery } from '../../api/trades'
import type { TradeSortKey } from '../../api/types'
import { PAGE_SIZE } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useTableLayout } from '../../hooks/useTableLayout'
import { nextSort } from '../../lib/sorting'
import { reviewTarget } from '../dataQuality/review'
import type { SavedView } from '../savedViews/api'
import { tradeQuery } from '../savedViews/settings'

interface Options {
  view?: SavedView
  fixedTicker?: string
}

export function useTradeLedger({ view, fixedTicker }: Options) {
  const { state: origin } = useLocation()
  const [layout, setLayout] = useTableLayout()
  const target = view || fixedTicker ? undefined : reviewTarget(origin).trade
  const [query, setQuery] = useState<TradeQuery>(() =>
    target
      ? {
          filters: { ticker: target.ticker, side: '', dateFrom: target.date, dateTo: target.date },
          sort: { key: 'trade_date', direction: 'ascending' },
        }
      : tradeQuery(view?.settings),
  )
  const [offset, setOffset] = useState(() =>
    target ? Math.floor((target.number - 1) / PAGE_SIZE) * PAGE_SIZE : 0,
  )

  const requestQuery = useMemo(
    () => (fixedTicker ? { ...query, filters: { ...query.filters, ticker: fixedTicker } } : query),
    [query, fixedTicker],
  )
  const loadTrades = useCallback(
    (signal: AbortSignal) => listTrades(requestQuery, { limit: PAGE_SIZE, offset }, signal),
    [requestQuery, offset],
  )
  const {
    state: trades,
    reload: reloadTrades,
    isRefreshing,
  } = useApiQuery(loadTrades, {
    keepPreviousData: true,
  })

  function showFromFirstPage(next: TradeQuery) {
    setQuery(next)
    setOffset(0)
  }

  function handleSort(sortKey: TradeSortKey) {
    showFromFirstPage({ ...query, sort: nextSort(query.sort, sortKey) })
  }

  function refresh() {
    setOffset(0)
    reloadTrades()
  }

  return {
    view,
    fixedTicker,
    requestQuery,
    query,
    trades,
    isRefreshing,
    layout,
    setLayout,
    setOffset,
    refresh,
    reloadTrades,
    reviewId: target?.id,
    onSort: handleSort,
    onFilter: (filters: TradeQuery['filters']) => showFromFirstPage({ ...query, filters }),
  }
}
