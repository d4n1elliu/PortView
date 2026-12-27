import LoadError from '../../components/ui/LoadError'
import { MUTED_TEXT } from '../../lib/styles'
import NotificationRow from './NotificationRow'
import { useNotificationPage } from './useNotifications'

export default function NotificationPreview() {
  const { state, reload } = useNotificationPage(5)
  if (state.status === 'loading')
    return (
      <p role="status" className={MUTED_TEXT + ' p-4'}>
        Loading notifications…
      </p>
    )
  if (state.status === 'error')
    return <LoadError className="p-4" message={state.message} onRetry={reload} />
  if (!state.data.items.length) return <p className={MUTED_TEXT + ' p-4'}>No notifications yet.</p>
  return (
    <ul className="divide-y divide-slate-200" aria-label="Recent notifications">
      {state.data.items.map((item) => (
        <NotificationRow item={item} key={item.id} />
      ))}
    </ul>
  )
}
