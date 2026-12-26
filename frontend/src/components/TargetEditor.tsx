import { useState } from 'react'
import { previewTargets } from '../api/allocation'
import type { AllocationReport } from '../api/allocation'
import { TEXT_INPUT } from '../lib/styles'
import ReviewDialog from './ReviewDialog'

interface Props {
  report: AllocationReport
  onPreview: (report: AllocationReport) => void
  onClose: () => void
}

export default function TargetEditor({ report, onPreview, onClose }: Props) {
  const { plan, rows, tickers } = report
  const [targets, setTargets] = useState(() =>
    rows.flatMap((row) =>
      row.ticker ? [{ ticker: row.ticker, percent: row.target_pct ?? row.weight_pct ?? '0' }] : [],
    ),
  )
  const selected = new Set(targets.map((target) => target.ticker))
  const available = tickers.filter((ticker) => !selected.has(ticker))
  const remaining =
    10000 - targets.reduce((sum, target) => sum + Math.round(Number(target.percent) * 100), 0)

  async function preview(data: FormData) {
    if (remaining < 0) throw new Error('Security targets cannot exceed 100% in total.')
    onPreview(
      await previewTargets({
        ...plan,
        targets,
        drift_limit_pp: String(data.get('drift')),
        concentration_limit_pct: String(data.get('concentration')),
      }),
    )
  }

  return (
    <ReviewDialog
      title={'Allocation targets · ' + plan.currency}
      action="Preview rebalance"
      reason={false}
      onClose={onClose}
      onSave={preview}
    >
      <p className="text-slate-600">
        Set the share of the portfolio for each security. A zero target models a full sale. The
        remainder stays in cash.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {targets.map(({ ticker, percent }, index) => (
          <label className="flex items-center justify-between gap-2 font-medium" key={ticker}>
            {ticker} (%)
            <input
              type="number"
              required
              min="0"
              max="100"
              step="0.01"
              className={TEXT_INPUT + ' max-w-32 text-right tabular-nums'}
              value={percent}
              onChange={(e) =>
                setTargets(
                  targets.map((t, i) => (i === index ? { ...t, percent: e.target.value } : t)),
                )
              }
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        {available.length > 0 && (
          <label>
            <span className="sr-only">Add security</span>
            <select
              className={TEXT_INPUT}
              value=""
              onChange={(e) => setTargets([...targets, { ticker: e.target.value, percent: '0' }])}
            >
              <option disabled value="">
                Add security…
              </option>
              {available.map((ticker) => (
                <option key={ticker}>{ticker}</option>
              ))}
            </select>
          </label>
        )}
        <p
          aria-live="polite"
          className={remaining < 0 ? 'font-medium text-red-700' : 'font-medium'}
        >
          {remaining < 0 ? 'Over target by ' : 'Cash target '}
          {Math.abs(remaining) / 100}%
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="font-medium">
          Drift alert (pp)
          <input
            className={TEXT_INPUT + ' mt-1'}
            type="number"
            name="drift"
            required
            min="0.01"
            max="100"
            step="0.01"
            defaultValue={plan.drift_limit_pp}
          />
        </label>
        <label className="font-medium">
          Concentration limit (%)
          <input
            className={TEXT_INPUT + ' mt-1'}
            type="number"
            name="concentration"
            required
            min="0.01"
            max="100"
            step="0.01"
            defaultValue={plan.concentration_limit_pct}
          />
        </label>
      </div>
      <p className="text-slate-600">
        Alerts highlight drift in percentage points and individual securities above the
        concentration limit. The simulation uses all targets.
      </p>
    </ReviewDialog>
  )
}
