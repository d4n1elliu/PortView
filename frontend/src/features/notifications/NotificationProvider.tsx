import type { ReactNode } from 'react'

import { useApiQuery } from '../../hooks/useApiQuery'
import { getUnreadCount } from './api'
import { NotificationContext, useVisibleRefresh } from './useNotifications'

export default function NotificationProvider({ children }: { children: ReactNode }) {
  const { state, reload } = useApiQuery(getUnreadCount, { keepPreviousData: true })
  useVisibleRefresh(reload)
  const unread = state.status === 'loaded' ? state.data.unread : null
  return <NotificationContext value={{ unread, refresh: reload }}>{children}</NotificationContext>
}
