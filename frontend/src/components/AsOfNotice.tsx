import { formatDate } from '../lib/format'
import Alert from './ui/Alert'
import Button from './ui/Button'

interface AsOfNoticeProps {
  asOf: string
  onBackToToday: () => void
}

function AsOfNotice({ asOf, onBackToToday }: AsOfNoticeProps) {
  return (
    <Alert variant="info">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          Showing holdings as at {formatDate(asOf)}, valued at the latest closing prices up to that
          date.
        </p>
        <Button variant="secondary" onClick={onBackToToday}>
          Back to today
        </Button>
      </div>
    </Alert>
  )
}

export default AsOfNotice
