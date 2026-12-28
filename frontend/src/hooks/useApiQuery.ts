import { useCallback, useEffect, useState } from 'react'

import { isAbortError, messageFrom } from '../api/client'

export type QueryState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded'; data: T }

type Outcome<T> = Exclude<QueryState<T>, { status: 'loading' }>

interface QueryOptions {
  /** 'reload' keeps data only while refreshing the same query. */
  keepPreviousData?: boolean | 'reload'
}

/**
 * Load data from the API and track whether it is loading, loaded or failed.
 *
 * Wrap `load` in useCallback. The data is fetched again whenever `load`
 * changes or `reload` is called.
 */
export function useApiQuery<T>(
  load: (signal: AbortSignal) => Promise<T>,
  { keepPreviousData = false }: QueryOptions = {},
) {
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState<{
    load: typeof load
    reloadCount: number
    outcome: Outcome<T>
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    load(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setResult({ load, reloadCount, outcome: { status: 'loaded', data } })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        const message = messageFrom(error, 'Could not load the data.')
        setResult({ load, reloadCount, outcome: { status: 'error', message } })
      })

    return () => controller.abort()
  }, [load, reloadCount])

  const reload = useCallback(() => setReloadCount((count) => count + 1), [])

  // An outcome from an earlier request means the current one is still loading.
  const isCurrent = result !== null && result.load === load && result.reloadCount === reloadCount
  const canKeep =
    result?.outcome.status === 'loaded' &&
    (keepPreviousData === true || (keepPreviousData === 'reload' && result.load === load))
  const state: QueryState<T> = isCurrent || canKeep ? result.outcome : { status: 'loading' }

  /** True while newer data loads behind the data on screen. */
  const isRefreshing = !isCurrent && canKeep

  return { state, reload, isRefreshing }
}
