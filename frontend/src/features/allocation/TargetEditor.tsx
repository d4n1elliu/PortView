import { useLayoutEffect, useRef, useState } from 'react'

import { previewTargets, type AllocationReport } from '../../api/allocation'
import ReviewDialog from '../../components/ReviewDialog'
import TrashIcon from '../../components/ui/TrashIcon'
import { TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { percent } from './weights'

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
  const picker = useRef<HTMLSelectElement>(null)
  const focusPicker = useRef(false)
  const held = new Set(rows.filter((row) => Number(row.quantity) > 0).map((row) => row.ticker))
  const current = new Map(rows.map((row) => [row.ticker, row.weight_pct]))
  const selected = new Set(targets.map((target) => target.ticker))
  const available = tickers.filter((ticker) => !selected.has(ticker))
  const allocated = targets.reduce(
    (sum, target) => sum + Math.round(Number(target.percent) * 100),
    0,
  )
  const remaining = 10000 - allocated
  const valid = targets.every(({ percent }) => {
    const value = Number(percent)
    return (
      percent !== '' &&
      Number.isFinite(value) &&
      value >= 0 &&
      Math.round(value * 100) / 100 === value
    )
  })

  useLayoutEffect(() => {
    if (!focusPicker.current) return
    focusPicker.current = false
    picker.current?.focus()
  }, [targets])

  async function preview(data: FormData) {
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
      busyLabel="Calculating…"
      failureMessage="Could not preview the rebalance."
      fixedActions
      reason={false}
      saveDisabled={!valid || remaining < 0}
      onClose={onClose}
      onSave={preview}
    >
      <p className="text-slate-600">
        Set a target for each security. A zero target models a full sale. The rest stays in cash.
      </p>
      <div className="top-0 z-10 space-y-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 [@media(min-height:36rem)]:sticky">
        <div
          aria-live="polite"
          className="flex flex-wrap justify-between gap-2 font-medium tabular-nums"
        >
          {valid ? (
            <>
              <span>Securities {percent(allocated / 100)}</span>
              <span className={remaining < 0 ? 'text-red-700' : 'text-teal-800'}>
                {remaining < 0 ? 'Over target by ' : 'Cash target '}
                {percent(Math.abs(remaining) / 100)}
              </span>
            </>
          ) : (
            'Enter a non-negative percentage with up to two decimal places for each security.'
          )}
        </div>
        {valid && remaining < 0 && (
          <p role="alert" className="text-xs font-medium text-red-700">
            Security targets cannot exceed 100% in total.
          </p>
        )}
        <div
          aria-hidden="true"
          className={'h-2 overflow-hidden rounded-full ' + (valid ? 'bg-teal-600' : 'bg-slate-200')}
        >
          {valid && (
            <div
              className={'h-full ' + (remaining < 0 ? 'bg-red-600' : 'bg-blue-600')}
              style={{ width: Math.min(allocated / 100, 100) + '%' }}
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Security weights</h3>
        {targets.length > 0 && rows.every((row) => row.weight_pct !== null) && (
          <button
            type="button"
            className={TEXT_LINK + ' scroll-mt-36 py-1 text-xs'}
            onClick={() =>
              setTargets(
                targets.map(({ ticker }) => ({ ticker, percent: current.get(ticker) ?? '0' })),
              )
            }
          >
            Use current weights
          </button>
        )}
      </div>
      {targets.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {targets.map(({ ticker, percent: target }, index) => {
            const added = !current.has(ticker)
            return (
              <div
                key={ticker}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"
              >
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <label className="font-semibold" htmlFor={'weight-' + ticker}>
                    {ticker}
                    <span className="sr-only"> (%)</span>
                  </label>
                  <p className="text-xs text-slate-600" id={'current-' + ticker}>
                    {added ? 'New security' : 'Current ' + percent(current.get(ticker) ?? null)}
                  </p>
                </div>
                <div className="relative w-28 shrink-0">
                  <input
                    type="number"
                    inputMode="decimal"
                    id={'weight-' + ticker}
                    autoFocus={added}
                    aria-describedby={'current-' + ticker}
                    required
                    min="0"
                    max="100"
                    step="0.01"
                    className={
                      TEXT_INPUT +
                      ' scroll-mt-36 pr-7 text-right tabular-nums invalid:border-red-500'
                    }
                    value={target}
                    onChange={(e) =>
                      setTargets(
                        targets.map((t, i) =>
                          i === index ? { ...t, percent: e.target.value } : t,
                        ),
                      )
                    }
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-slate-600"
                  >
                    %
                  </span>
                </div>
                {!held.has(ticker) && (
                  <button
                    type="button"
                    aria-label={'Remove ' + ticker}
                    className="grid size-11 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-700 sm:size-10"
                    onClick={() => {
                      focusPicker.current = true
                      setTargets(targets.filter((t) => t.ticker !== ticker))
                    }}
                  >
                    <TrashIcon />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {available.length > 0 && (
        <select
          ref={picker}
          aria-label="Add security"
          className={TEXT_INPUT + ' scroll-mt-36 sm:max-w-xs'}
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
      )}
      <div className="space-y-3 border-t border-slate-200 pt-4">
        <h3 className="font-semibold">Alert limits</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="font-medium">
            Drift alert (pp)
            <input
              className={TEXT_INPUT + ' mt-1'}
              type="number"
              name="drift"
              inputMode="decimal"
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
              inputMode="decimal"
              required
              min="0.01"
              max="100"
              step="0.01"
              defaultValue={plan.concentration_limit_pct}
            />
          </label>
        </div>
        <p className="text-xs text-slate-600">
          Drift measures the gap from target in percentage points. Concentration applies to
          individual securities. The simulation uses all targets.
        </p>
      </div>
    </ReviewDialog>
  )
}
