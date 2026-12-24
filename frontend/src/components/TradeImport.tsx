import { TRADE_CSV_COLUMNS, importTrades } from '../api/trades'
import Card from './Card'
import CsvImportForm from './CsvImportForm'

interface TradeImportProps {
  tickers: string[]
  onImported: () => void
}

function TradeImport({ tickers, onImported }: TradeImportProps) {
  return (
    <Card title="Import trades">
      <CsvImportForm upload={importTrades} singular="trade" plural="trades" onImported={onImported}>
        <div className="space-y-1 text-sm text-slate-600">
          <p>
            Upload a CSV file with the columns{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">
              {TRADE_CSV_COLUMNS.join(', ')}
            </code>
            .
          </p>
          <p>
            Each sale must be covered by the units held on its trade date. For trades on the same
            day, PortView checks saved trades first, then CSV rows in file order.
          </p>
          {tickers.length > 0 && <p>Known tickers: {tickers.join(', ')}.</p>}
        </div>
      </CsvImportForm>
    </Card>
  )
}

export default TradeImport
