import { createContext, useCallback, useContext, useEffect } from 'react'

import { useApiQuery } from '../../hooks/useApiQuery'
import { getNotifications } from './api'
import type { NotificationFilters, UnreadCount } from './api'

export const NotificationContext = createContext<{
  counts: UnreadCount | null
  refresh: () => void
} | null>(null)

export function useNotifications() {
  return useContext(NotificationContext)
}

export function useVisibleRefresh(refresh: () => void) {
  useEffect(() => {
    let lastRefresh = 0
    function sync() {
      if (document.hidden || Date.now() - lastRefresh < 1000) return
      lastRefresh = Date.now()
      refresh()
    }
    const timer = window.setInterval(sync, 60_000)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
    }
  }, [refresh])
}

export function useNotificationPage({
  limit,
  offset,
  category,
  since,
  unreadOnly,
  bellOnly,
}: NotificationFilters) {
  const load = useCallback(
    (signal: AbortSignal) =>
      getNotifications({ category, since, unreadOnly, limit, offset, bellOnly }, signal),
    [category, since, unreadOnly, limit, offset, bellOnly],
  )
  const query = useApiQuery(load, { keepPreviousData: 'reload' })
  useVisibleRefresh(query.reload)
  return query
}
