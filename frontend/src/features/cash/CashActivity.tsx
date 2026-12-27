import TickerLink from '../../components/TickerLink'
import { formatCurrency, formatDate, formatProfit } from '../../lib/format'
import { TEXT_LINK } from '../../lib/styles'
import type { CashEntry } from './api'

interface Props {
  entries: CashEntry[]
  onVoid?: (entry: CashEntry) => void
}

export default function CashActivity({ entries, onVoid }: Props) {
  return (
    <ul className="divide-y divide-slate-100 border-t border-slate-200">
      {entries.map((entry) => {
        const transfer = entry.kind === 'deposit' || entry.kind === 'withdrawal'
        return (
          <li
            key={entry.kind + entry.id}
            className="grid grid-cols-2 items-center gap-x-4 gap-y-2 px-5 py-4 text-sm wrap-anywhere sm:grid-cols-[8rem_1fr_1fr_auto] sm:px-6"
          >
            <div>
              <p className="font-medium capitalize">{entry.kind}</p>
              <p className="text-xs text-slate-500">{formatDate(entry.effective_date)}</p>
            </div>
            <div className="max-sm:col-start-1 max-sm:row-start-2">
              {transfer ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <div>
                    {entry.reference && <p>{entry.reference}</p>}
                    <p className="text-xs text-slate-500">
                      {entry.recorded_by}
                      {entry.import_batch_id && ' · Import #' + entry.import_batch_id}
                    </p>
                  </div>
                  {onVoid && (
                    <button
                      type="button"
                      className={TEXT_LINK}
                      aria-label={'Void ' + entry.kind + ' ' + entry.id}
                      onClick={() => onVoid(entry)}
                    >
                      Void
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <TickerLink ticker={entry.reference} />
                  {entry.import_batch_id &&
                    (entry.kind === 'dividend' || entry.kind === 'distribution') && (
                      <p className="text-xs text-slate-600">
                        Income import #{entry.import_batch_id}
                      </p>
                    )}
                </>
              )}
            </div>
            <p className="text-right font-medium tabular-nums max-sm:col-start-2 max-sm:row-start-1">
              <span className="text-xs text-slate-500">{entry.currency} </span>
              {formatProfit(entry.amount, entry.currency)}
            </p>
            <p className="text-right tabular-nums max-sm:col-start-2 max-sm:row-start-2 sm:min-w-32">
              <span className="text-xs text-slate-500 sm:block">Balance </span>
              {formatCurrency(entry.balance, entry.currency)}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
