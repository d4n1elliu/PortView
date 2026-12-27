import NotificationPreferencesScreen from '../features/notifications/NotificationPreferencesScreen'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'

export default function NotificationPreferencesPage() {
  const { state } = useAuth()
  if (state.status !== 'signedIn') return null
  return (
    <PageLayout>
      <NotificationPreferencesScreen key={state.user.email} email={state.user.email} />
    </PageLayout>
  )
}
