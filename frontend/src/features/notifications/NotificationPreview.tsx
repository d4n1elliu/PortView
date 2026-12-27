import LoadError from '../../components/ui/LoadError'
import { MUTED_TEXT } from '../../lib/styles'
import NotificationRow from './NotificationRow'
import { useNotificationPage, useNotifications } from './useNotifications'

export default function NotificationPreview() {
  const { state, reload } = useNotificationPage({ limit: 5, bellOnly: true })
  const muted = useNotifications()?.counts?.muted_categories?.length
  if (state.status === 'loading')
    return (
      <p role="status" className={MUTED_TEXT + ' p-4'}>
        Loading notifications…
      </p>
    )
  if (state.status === 'error')
    return <LoadError className="p-4" message={state.message} onRetry={reload} />
  if (!state.data.items.length)
    return (
      <p className={MUTED_TEXT + ' p-4'}>
        {muted ? 'No recent notifications in the categories shown here.' : 'No notifications yet.'}
      </p>
    )
  return (
    <ul className="divide-y divide-slate-200" aria-label="Recent notifications">
      {state.data.items.map((item) => (
        <NotificationRow item={item} key={item.id} />
      ))}
    </ul>
  )
}
