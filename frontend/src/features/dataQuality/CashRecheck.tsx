import { Link } from 'react-router'

import Alert from '../../components/ui/Alert'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount } from '../../lib/format'
import { ACTION_BUTTON } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { getDataQuality } from './api'
import { categoryOf } from './review'

export default function CashRecheck() {
  const { state, reload } = useApiQuery(getDataQuality)
  if (state.status === 'loading')
    return (
      <p role="status" className="text-sm">
        Checking cash history…
      </p>
    )
  if (state.status === 'error') {
    return (
      <Alert variant="warning">
        The changes were saved, but the data quality check failed.{' '}
        <button type="button" className={ACTION_BUTTON} onClick={reload}>
          Retry check
        </button>
      </Alert>
    )
  }
  const count = state.data.issues.filter((issue) => categoryOf(issue) === 'Cash').length
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <p role="status" className={count ? 'text-amber-800' : 'text-slate-600'}>
        {count
          ? formatCount(count, 'cash issue', 'cash issues') + ' to review.'
          : 'No cash issues found.'}
      </p>
      <Link className={ACTION_BUTTON} to={ROUTES.dataQuality} state={{ category: 'Cash' }}>
        View data quality
      </Link>
    </div>
  )
}
