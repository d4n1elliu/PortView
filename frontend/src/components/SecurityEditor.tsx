import { useState } from 'react'
import { saveSecurity } from '../api/securities'
import type { CatalogueAction, CatalogueEntry } from '../api/securities'
import type { Security } from '../api/types'
import { MUTED_TEXT, TEXT_INPUT } from '../lib/styles'
import Alert from './ui/Alert'
import ReviewDialog from './ReviewDialog'

interface Props {
  action: CatalogueAction
  securities: CatalogueEntry[]
  onSaved: (security: Security) => void
  onClose: () => void
}

const actions = {
  add: 'Add security',
  edit: 'Save changes',
  archive: 'Archive security',
  restore: 'Restore security',
}
const titles = { edit: 'Edit', archive: 'Archive', restore: 'Restore' }

function asxCode(value: string) {
  const ticker = value.trim()
  return /^[a-z0-9]{1,12}(?:\.ax)?$/i.test(ticker) ? ticker.toUpperCase().replace(/\.AX$/, '') : ''
}

function TickerField() {
  const [ticker, setTicker] = useState('')
  const code = asxCode(ticker)
  return (
    <div className="space-y-1">
      <label className="block font-medium">
        ASX ticker
        <input
          name="ticker"
          required
          maxLength={15}
          placeholder="BHP or BHP.AX"
          className={TEXT_INPUT + ' mt-1 uppercase'}
          value={ticker}
          onChange={(event) => setTicker(event.target.value)}
          aria-describedby="ticker-hint"
        />
      </label>
      <p id="ticker-hint" className={MUTED_TEXT}>
        {code
          ? `Yahoo symbol ${code}.AX · AUD`
          : 'Use up to 12 letters or digits with an optional .AX suffix. Currency is AUD.'}
      </p>
    </div>
  )
}

export default function SecurityEditor({ action, securities, onSaved, onClose }: Props) {
  const row = action.type === 'add' ? undefined : action.row
  const sectors = new Set(securities.map((s) => s.sector))
  const classes = new Set(['Equity', 'ETF', ...securities.map((s) => s.asset_class)])
  return (
    <ReviewDialog
      title={
        action.type === 'add' ? 'Add to catalogue' : `${titles[action.type]} ${action.row.ticker}`
      }
      action={actions[action.type]}
      fixedActions
      reason={action.type !== 'add'}
      onClose={onClose}
      onSave={async (data) => {
        if (action.type === 'add') {
          const ticker = asxCode(String(data.get('ticker')))
          if (!ticker)
            throw new Error(
              'Enter an ASX ticker with up to 12 letters or digits. The .AX suffix is optional.',
            )
          data.set('ticker', ticker)
        }
        if (action.type === 'edit' || action.type === 'add') {
          for (const key of ['name', 'sector', 'asset_class']) {
            if (!String(data.get(key)).trim())
              throw new Error('Enter a name, sector and asset class.')
          }
        }
        onSaved(await saveSecurity(action, data))
      }}
    >
      {row && (
        <p className="font-medium wrap-anywhere">
          {row.name} · {row.ticker} · {row.currency}
        </p>
      )}
      {action.type === 'archive' ? (
        <Alert variant="warning">
          Archiving removes this ticker from new entries and scheduled price refreshes. You can
          restore it with its price history. Only unused securities can be archived.
        </Alert>
      ) : action.type === 'restore' ? (
        <p>Restore this ticker to the shared catalogue and resume scheduled price refreshes.</p>
      ) : (
        <>
          {row ? (
            <p className={MUTED_TEXT}>
              These details apply throughout PortView, including historical views. The ticker and
              currency stay fixed.
            </p>
          ) : (
            <>
              <TickerField />
              <p className={MUTED_TEXT}>
                Check the ASX listing before saving. PortView checks the code format and requests
                prices at the next scheduled refresh. The ticker and currency stay fixed.
              </p>
            </>
          )}
          <label className="block font-medium">
            Security name
            <input
              name="name"
              className={TEXT_INPUT + ' mt-1'}
              defaultValue={row?.name}
              maxLength={200}
              required
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              Sector
              <input
                className={TEXT_INPUT + ' mt-1'}
                name="sector"
                list="sectors"
                defaultValue={row?.sector}
                placeholder="e.g. Materials"
                maxLength={100}
                required
              />
              <datalist id="sectors">
                {[...sectors].sort().map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>
            <label>
              Asset class
              <input
                className={TEXT_INPUT + ' mt-1'}
                name="asset_class"
                list="classes"
                defaultValue={row?.asset_class ?? 'Equity'}
                maxLength={50}
                required
              />
              <datalist id="classes">
                {[...classes].sort().map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>
          </div>
        </>
      )}
    </ReviewDialog>
  )
}
