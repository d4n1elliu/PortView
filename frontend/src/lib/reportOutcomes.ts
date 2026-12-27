import type { ReportDelivery } from '../api/reports'
import type { BadgeTone } from '../components/ui/Badge'

export const reportOutcomes: Record<ReportDelivery['status'], { tone: BadgeTone; label: string }> =
  {
    sent: { tone: 'positive', label: 'Sent' },
    retrying: { tone: 'warning', label: 'Retry scheduled' },
    failed: { tone: 'negative', label: 'Sending failed' },
    cancelled: { tone: 'neutral', label: 'Cancelled' },
    expired: { tone: 'warning', label: 'Delivery window expired' },
    empty: { tone: 'neutral', label: 'Skipped · No activity' },
    invalid: { tone: 'negative', label: 'Report generation failed' },
  }
