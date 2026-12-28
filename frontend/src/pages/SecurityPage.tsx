import { useParams } from 'react-router'

import SecurityDetails from '../features/securities/SecurityDetails'
import PageLayout from '../layouts/PageLayout'

export default function SecurityPage() {
  const ticker = (useParams().ticker ?? '').toUpperCase()
  return (
    <PageLayout>
      <SecurityDetails key={ticker} ticker={ticker} />
    </PageLayout>
  )
}
