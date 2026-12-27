import DataQualityScreen from '../features/dataQuality/DataQualityScreen'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'

export default function DataQualityPage() {
  const { state } = useAuth()
  if (state.status !== 'signedIn') return null
  return (
    <PageLayout>
      <DataQualityScreen user={state.user} />
    </PageLayout>
  )
}
