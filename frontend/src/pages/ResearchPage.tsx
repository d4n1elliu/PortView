import { useLocation } from 'react-router'

import ResearchLibrary from '../features/research/ResearchLibrary'
import PageLayout from '../layouts/PageLayout'

export default function ResearchPage() {
  const { key, state } = useLocation()
  return (
    <PageLayout>
      <ResearchLibrary key={state?.libraryKey ?? key} />
    </PageLayout>
  )
}
