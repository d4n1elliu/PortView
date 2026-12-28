import { useState } from 'react'
import type { FormEvent } from 'react'
import { messageFrom } from '../api/client'
import { previewSplit, recordSplit } from '../api/corporateActions'
import type { SplitInput, SplitPreview } from '../api/corporateActions'
import { useToday } from '../hooks/useToday'
import { formatCount, formatCurrency, formatDate, formatQuantity, NO_VALUE } from '../lib/format'
import { MUTED_TEXT, TEXT_INPUT } from '../lib/styles'
import Alert from './ui/Alert'
import Button from './ui/Button'
import ScrollableTable from './ui/ScrollableTable'
import ReviewDialog from './ReviewDialog'

interface Props {
  tickers: string[]
  onSaved: (ticker: string) => void
  onCancel: () => void
}

interface Review {
  input: SplitInput
  preview: SplitPreview
}

function Impact({ input, preview }: Review) {
  const cost = (value: string | null) =>
    value === null ? NO_VALUE : formatCurrency(value, preview.currency, 6)
  const from = input.legacy_adjusted_from
  const basis =
    from === 'all'
      ? 'already adjusted'
      : from
        ? 'adjusted from ' + formatDate(from)
        : 'original prices'
  return (
    <>
      <p>
        Apply the {input.new_units}-for-{input.old_units}{' '}
        {input.new_units > input.old_units ? 'split' : 'consolidation'} before trading on{' '}
        {formatDate(input.effective_date)}.
      </p>
      <ScrollableTable
        label="Position before and after the split"
        className="w-full text-right tabular-nums"
      >
        <thead>
          <tr className="text-slate-500">
            <th scope="col" className="text-left font-medium">
              Position
            </th>
            <th scope="col" className="font-medium">
              Before
            </th>
            <th scope="col" className="font-medium">
              After
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          <tr>
            <th scope="row" className="py-2 text-left font-medium">
              Units
            </th>
            <td>{formatQuantity(preview.units_before)}</td>
            <td>{formatQuantity(preview.units_after)}</td>
          </tr>
          <tr>
            <th scope="row" className="py-2 text-left font-medium">
              Average cost
            </th>
            <td>{cost(preview.average_cost_before)}</td>
            <td>{cost(preview.average_cost_after)}</td>
          </tr>
        </tbody>
      </ScrollableTable>
      <p className="rounded-md bg-slate-50 p-3">
        Cost basis stays at {preview.currency}{' '}
        {formatCurrency(preview.cost_basis, preview.currency)}. The split creates no cash flow.
      </p>
      {Number(preview.units_before) === 0 && (
        <Alert variant="warning">
          No units were held at the start of this date. The split still affects price history and
          earlier trades imported later.
        </Alert>
      )}
      {preview.legacy_prices > 0 && (
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" required />I checked{' '}
          {formatCount(preview.legacy_prices, 'earlier close', 'earlier closes')} against the source
          ({basis}).
        </label>
      )}
    </>
  )
}

export default function SplitForm({ tickers, onSaved, onCancel }: Props) {
  const today = useToday()
  const [basis, setBasis] = useState('original')
  const [review, setReview] = useState<Review>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const input: SplitInput = {
      ticker: String(data.get('ticker')),
      effective_date: String(data.get('effective_date')),
      new_units: Number(data.get('new_units')),
      old_units: Number(data.get('old_units')),
      legacy_adjusted_from:
        basis === 'mixed' ? String(data.get('cutoff')) : basis === 'all' ? 'all' : null,
    }
    setBusy(true)
    setError('')
    try {
      setReview({ input, preview: await previewSplit(input) })
    } catch (err) {
      setError(messageFrom(err, 'Could not preview the split.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form onSubmit={submit} className="@container mb-4 border-b border-slate-200 pb-4">
        <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
          <p className={MUTED_TEXT}>
            Use the issuer’s ratio. A 2-for-1 split doubles the units. A 1-for-5 consolidation
            divides them by five.
          </p>
          <div className="grid gap-3 @min-[21rem]:grid-cols-2 @3xl:grid-cols-4">
            <label>
              Security
              <select
                name="ticker"
                required
                defaultValue={tickers.length === 1 ? tickers[0] : ''}
                className={TEXT_INPUT + ' mt-1'}
              >
                <option value="">Choose a ticker</option>
                {tickers.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Effective date
              <input
                name="effective_date"
                type="date"
                required
                max={today}
                className={TEXT_INPUT + ' mt-1'}
              />
            </label>
            <label>
              New units
              <input
                name="new_units"
                type="number"
                inputMode="numeric"
                min="1"
                max="1000000"
                placeholder="2"
                required
                className={TEXT_INPUT + ' mt-1'}
              />
            </label>
            <label>
              Old units
              <input
                name="old_units"
                type="number"
                inputMode="numeric"
                min="1"
                max="1000000"
                placeholder="1"
                required
                className={TEXT_INPUT + ' mt-1'}
              />
            </label>
          </div>
          <div className="grid gap-3 @lg:grid-cols-2">
            <label>
              Earlier closes without adjustment data
              <select
                value={basis}
                onChange={(e) => setBasis(e.target.value)}
                className={TEXT_INPUT + ' mt-1'}
              >
                <option value="original">Original prices</option>
                <option value="all">Already adjusted for this split</option>
                <option value="mixed">Adjusted from a date</option>
              </select>
            </label>
            {basis === 'mixed' && (
              <label>
                First adjusted close
                <input
                  type="date"
                  required
                  max={today}
                  name="cutoff"
                  className={TEXT_INPUT + ' mt-1'}
                />
              </label>
            )}
          </div>
          <p className={MUTED_TEXT}>
            Check older prices against your source. PortView handles new Yahoo closes automatically.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex gap-2">
            <Button type="submit">{busy ? 'Checking…' : 'Preview split'}</Button>
            <Button variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </fieldset>
      </form>
      {review && (
        <ReviewDialog
          title={'Review ' + review.input.ticker + ' split'}
          action="Confirm split"
          reason={false}
          onClose={() => setReview(undefined)}
          onSave={async () => {
            await recordSplit(review.input, review.preview.review)
            onSaved(review.input.ticker)
          }}
        >
          <Impact {...review} />
        </ReviewDialog>
      )}
    </>
  )
}
