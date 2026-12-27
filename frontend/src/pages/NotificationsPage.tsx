import { useLocation } from 'react-router'

import NotificationsScreen from '../features/notifications/NotificationsScreen'
import PageLayout from '../layouts/PageLayout'

export default function NotificationsPage() {
  const { key } = useLocation()
  return (
    <PageLayout>
      <NotificationsScreen key={key} />
    </PageLayout>
  )
}
