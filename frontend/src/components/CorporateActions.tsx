import { useCallback, useState } from 'react'
import { listSplits, reverseSplit } from '../api/corporateActions'
import type { Split } from '../api/corporateActions'
import { useApiQuery } from '../hooks/useApiQuery'
import { useAuth } from '../lib/auth'
import { formatDate, formatDateTime } from '../lib/format'
import { can } from '../lib/roles'
import { MUTED_TEXT } from '../lib/styles'
import Alert from './ui/Alert'
import Badge from './ui/Badge'
import Button from './ui/Button'
import Card from './ui/Card'
import LoadState from './ui/LoadState'
import Pagination from './ui/Pagination'
import ReviewDialog from './ReviewDialog'
import SplitForm from './SplitForm'
import TickerLink from './TickerLink'

type Props = ({ ticker: string; tickers?: never } | { ticker?: never; tickers: string[] }) & {
  onChanged?: () => void
}

function description(split: Split) {
  const type = split.new_units > split.old_units ? 'split' : 'consolidation'
  return split.new_units + '-for-' + split.old_units + ' ' + type
}

export default function CorporateActions({ ticker, tickers, onChanged }: Props) {
  const { state: auth } = useAuth()
  const operations = can(auth.status === 'signedIn' ? auth.user : null, 'import_trades')
  const [offset, setOffset] = useState(0)
  const [adding, setAdding] = useState(false)
  const [reversing, setReversing] = useState<Split>()
  const [notice, setNotice] = useState('')
  const load = useCallback(
    (signal: AbortSignal) => listSplits(ticker, offset, signal),
    [ticker, offset],
  )
  const { state, reload } = useApiQuery(load)

  function changed(message: string) {
    setAdding(false)
    setNotice(message)
    setOffset(0)
    reload()
    onChanged?.()
  }

  return (
    <Card
      title="Corporate actions"
      aside={
        operations &&
        !adding && (
          <Button
            variant="secondary"
            disabled={tickers?.length === 0}
            onClick={() => {
              setNotice('')
              setAdding(true)
            }}
          >
            Record split
          </Button>
        )
      }
    >
      {notice && <Alert variant="success">{notice}</Alert>}
      {operations && adding && (
        <SplitForm
          tickers={tickers ?? [ticker]}
          onCancel={() => setAdding(false)}
          onSaved={(symbol) =>
            changed(symbol + ' split recorded. Portfolio figures have been updated.')
          }
        />
      )}
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading corporate actions…"
        emptyText="No splits or consolidations recorded yet."
        isEmpty={(data) => !data.total}
      >
        {(data) => (
          <>
            <ul className="divide-y divide-slate-100">
              {data.items.map((split) => (
                <li
                  key={split.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {ticker ? (
                        <span className="font-medium">{ticker}</span>
                      ) : (
                        <TickerLink ticker={split.ticker} />
                      )}
                      <span>{description(split)}</span>
                      <Badge tone={split.reversed_at ? 'neutral' : 'positive'}>
                        {split.reversed_at ? 'Reversed' : 'Active'}
                      </Badge>
                    </div>
                    <p>Effective {formatDate(split.effective_date)}</p>
                    <p className={MUTED_TEXT}>
                      Recorded by {split.recorded_by} · {formatDateTime(split.created_at)}
                    </p>
                    {split.reversed_at && (
                      <p className="break-words text-slate-600">
                        Reversed by {split.reversed_by} · {formatDateTime(split.reversed_at)} ·{' '}
                        {split.reversal_reason}
                      </p>
                    )}
                  </div>
                  {operations && !split.reversed_at && (
                    <Button
                      variant="secondary"
                      aria-label={'Reverse ' + split.ticker + ' split ' + split.id}
                      onClick={() => setReversing(split)}
                    >
                      Reverse
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <Pagination
              offset={offset}
              total={data.total}
              pageSize={data.limit}
              onChange={setOffset}
            />
          </>
        )}
      </LoadState>
      {operations && reversing && (
        <ReviewDialog
          title={'Reverse ' + reversing.ticker + ' split'}
          action="Reverse split"
          onClose={() => setReversing(undefined)}
          onSave={async (data) => {
            await reverseSplit(reversing.id, String(data.get('reason')).trim())
            changed(reversing.ticker + ' split reversed. The original entry remains in history.')
          }}
        >
          <p>
            This removes the {description(reversing)} effective{' '}
            {formatDate(reversing.effective_date)} from portfolio calculations. Later sales must
            still be covered.
          </p>
        </ReviewDialog>
      )}
    </Card>
  )
}
