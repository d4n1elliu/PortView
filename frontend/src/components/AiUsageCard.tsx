import { getAiUsage } from '../api/ai'
import { useApiQuery } from '../hooks/useApiQuery'
import { aiUsageDetails } from '../lib/aiUsage'
import Card from './ui/Card'
import DetailsList from './ui/DetailsList'
import LoadState from './ui/LoadState'

function AiUsageCard() {
  const { state, reload } = useApiQuery(getAiUsage)

  return (
    <Card title="AI usage">
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading AI usage…"
        emptyText=""
        isEmpty={() => false}
      >
        {(usage) => <DetailsList details={aiUsageDetails(usage)} />}
      </LoadState>
    </Card>
  )
}

export default AiUsageCard
