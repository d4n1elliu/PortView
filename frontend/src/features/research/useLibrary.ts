import { useCallback, useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'

import { searchLibrary } from '../../api/research'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useTableLayout } from '../../hooks/useTableLayout'
import { nextSort, type SortBy } from '../../lib/sorting'
import {
  CLEAR_FILTERS,
  libraryRequest,
  librarySearch,
  readLibrary,
  type LibrarySort,
  type LibraryView,
} from './library'

export function useLibrary() {
  const { search, key, state: origin } = useLocation()
  const [, setParams] = useSearchParams()
  const [view, setView] = useState(() => readLibrary(search))
  const [automaticLayout] = useTableLayout()
  const layout = view.layout || automaticLayout
  const [term, setTerm] = useState(view.q)
  const pending = term.trim() !== view.q
  const params = librarySearch(view)
  const libraryKey = origin?.libraryKey ?? key
  const sort: SortBy<LibrarySort> = {
    key: view.sort,
    direction: view.order === 'asc' ? 'ascending' : 'descending',
  }
  const invalidRange = !!view.date_to && view.date_from > view.date_to
  const request = invalidRange ? '' : libraryRequest(view)
  const load = useCallback(
    (signal: AbortSignal) => (request ? searchLibrary(request, signal) : Promise.resolve(null)),
    [request],
  )
  const { state, reload, isRefreshing } = useApiQuery(load, { keepPreviousData: true })
  const update = useCallback(
    (changes: Partial<LibraryView>) => {
      setView((current) => ({ ...current, q: term.trim(), page: 1, ...changes }))
    },
    [term],
  )

  // Merge rapid filter changes locally before replacing the history entry.
  useEffect(() => {
    if (params !== search) setParams(params, { replace: true, state: { libraryKey } })
  }, [params, search, setParams, libraryKey])

  useEffect(() => {
    if (!pending) return
    const timer = window.setTimeout(() => update({}), 250)
    return () => window.clearTimeout(timer)
  }, [pending, update])

  function clearFilters() {
    setTerm('')
    update(CLEAR_FILTERS)
  }

  function sortBy(key: LibrarySort) {
    const { direction } = nextSort(sort, key)
    update({ sort: key, order: direction === 'ascending' ? 'asc' : 'desc' })
  }

  return {
    view,
    layout,
    sort,
    term,
    setTerm,
    update,
    clearFilters,
    sortBy,
    reload,
    state,
    invalidRange,
    busy: pending || isRefreshing,
    filtered: !!(term || view.ticker || view.date_from || view.date_to || view.format),
    page: state.status === 'loaded' && !invalidRange ? state.data : null,
  }
}

export type Library = ReturnType<typeof useLibrary>
