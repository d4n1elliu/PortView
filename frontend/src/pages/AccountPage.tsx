import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'

import AiUsageCard from '../components/AiUsageCard'
import Card from '../components/ui/Card'
import DetailsList from '../components/ui/DetailsList'
import AccountSecurity from '../features/account/AccountSecurity'
import EmailPreferences from '../features/notifications/EmailPreferences'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS, allowedActions } from '../lib/roles'
import { TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

function AccountPage() {
  const { state } = useAuth()
  const { hash, key } = useLocation()
  useEffect(() => {
    if (
      hash !== '#security-activity' &&
      hash !== '#price-alert-emails' &&
      hash !== '#report-emails'
    )
      return
    const section = document.getElementById(hash.slice(1))
    const main = section?.closest('main')
    if (!section || !main) return
    section.focus({ preventScroll: true })
    const align = () => section.scrollIntoView({ block: 'start' })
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
    section.addEventListener('blur', stop, { signal: controller.signal })
    return stop
  }, [hash, key])
  if (state.status !== 'signedIn') return null
  const { user } = state

  return (
    <PageLayout title="Account">
      <Card
        title="Your details"
        aside={
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link className={TEXT_LINK} to={ROUTES.gettingStarted}>
              Getting started
            </Link>
            <Link className={TEXT_LINK} to={ROUTES.notificationPreferences}>
              Notification preferences
            </Link>
          </div>
        }
      >
        <DetailsList
          details={[
            { label: 'Name', value: user.name },
            { label: 'Email', value: user.email },
            { label: 'Role', value: ROLE_LABELS[user.role] },
            { label: 'Can', value: allowedActions(user) },
          ]}
        />
      </Card>
      <EmailPreferences key={user.email} email={user.email} />
      {user.ai_enabled && <AiUsageCard />}
      <AccountSecurity key={`security-${user.email}`} />
    </PageLayout>
  )
}

export default AccountPage
