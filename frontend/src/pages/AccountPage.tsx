import { useEffect } from 'react'
import { useLocation } from 'react-router'

import AiUsageCard from '../components/AiUsageCard'
import Card from '../components/ui/Card'
import DetailsList from '../components/ui/DetailsList'
import PortfolioReportCard from '../components/PortfolioReportCard'
import AccountSecurity from '../features/account/AccountSecurity'
import HealthAlertSettings from '../features/health/HealthAlertSettings'
import PriceAlertEmailCard from '../features/watchlist/PriceAlertEmailCard'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS, allowedActions } from '../lib/roles'

function AccountPage() {
  const { state } = useAuth()
  const { hash, key } = useLocation()
  useEffect(() => {
    if (hash !== '#security-activity') return
    const activity = document.getElementById('security-activity')
    const main = activity?.closest('main')
    if (!activity || !main) return
    activity.focus({ preventScroll: true })
    const align = () => activity.scrollIntoView({ block: 'start' })
    align()
    // Earlier account cards expand independently. Follow the target until the user takes over.
    const observer = new ResizeObserver(align)
    observer.observe(main)
    const controller = new AbortController()
    function stop() {
      observer.disconnect()
      controller.abort()
    }
    for (const event of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
      window.addEventListener(event, stop, { signal: controller.signal, passive: true })
    }
    activity.addEventListener('blur', stop, { signal: controller.signal })
    return stop
  }, [hash, key])
  if (state.status !== 'signedIn') return null
  const { user } = state

  return (
    <PageLayout title="Account">
      <Card title="Your details">
        <DetailsList
          details={[
            { label: 'Name', value: user.name },
            { label: 'Email', value: user.email },
            { label: 'Role', value: ROLE_LABELS[user.role] },
            { label: 'Can', value: allowedActions(user) },
          ]}
        />
      </Card>
      <PriceAlertEmailCard key={user.email} email={user.email} />
      <HealthAlertSettings key={`health-${user.email}`} email={user.email} />
      <PortfolioReportCard key={`reports-${user.email}`} email={user.email} />
      {user.ai_enabled && <AiUsageCard />}
      <AccountSecurity key={`security-${user.email}`} />
    </PageLayout>
  )
}

export default AccountPage
