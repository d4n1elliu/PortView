import type { ReactNode } from 'react'

import { useApiQuery } from '../../hooks/useApiQuery'
import { getUnreadCount } from './api'
import { NotificationContext, useVisibleRefresh } from './useNotifications'

export default function NotificationProvider({ children }: { children: ReactNode }) {
  const { state, reload } = useApiQuery(getUnreadCount, { keepPreviousData: true })
  useVisibleRefresh(reload)
  const counts = state.status === 'loaded' ? state.data : null
  return <NotificationContext value={{ counts, refresh: reload }}>{children}</NotificationContext>
}
