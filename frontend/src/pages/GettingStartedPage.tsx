import { Link } from 'react-router'

import SetupGuide from '../features/onboarding/SetupGuide'
import PageHeader from '../layouts/PageHeader'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { HEADER_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

function GettingStartedPage() {
  const { state } = useAuth()
  if (state.status !== 'signedIn') return null

  return (
    <PageLayout>
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader title="Getting started">
          <Link className={HEADER_LINK} to={ROUTES.dashboard}>
            Back to dashboard
          </Link>
        </PageHeader>
        <SetupGuide user={state.user} />
      </div>
    </PageLayout>
  )
}

export default GettingStartedPage
