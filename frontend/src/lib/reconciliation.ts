import { parse } from 'csv-parse/browser/esm/sync'

import type { Statement } from '../api/statement'
import { LOCALE } from '../config'

type Closing = Pick<Statement, 'date_to' | 'currency' | 'closing' | 'positions'>

export const COMPARISON_STATUSES = [
  'Different',
  'Broker only',
  'PortView only',
  'Check ledger',
  'Match',
] as const
type Status = (typeof COMPARISON_STATUSES)[number]

export interface ComparisonRow {
  ticker: string | null
  name?: string
  portfolio: bigint | null
  broker: bigint
  difference: bigint | null
  status: Status
}

export interface ComparisonFilters {
  query: string
  status: 'all' | 'review' | Status
  balance: 'all' | 'positions' | 'cash'
}

const MAX_ROWS = 5000
const UNIT_PLACES = 6
const CASH_PLACES = 2

// Keep differences exact even when the final fractional unit is below Number precision.
function amount(text: string, places: number, error: string): bigint {
  const value = text.trim()
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value)) throw new Error(error)
  const [whole, fraction = ''] = value.replaceAll(',', '').split('.')
  if (whole.length > 30 || fraction.length > places) throw new Error(error)
  return BigInt(whole + fraction.padEnd(places, '0'))
}

function decimal(value: bigint, cash: boolean, grouped = false) {
  const places = cash ? CASH_PLACES : UNIT_PLACES
  const sign = value < 0n ? '-' : ''
  const digits = (value < 0n ? -value : value).toString().padStart(places + 1, '0')
  const whole = digits.slice(0, -places)
  const fraction = digits.slice(-places)
  const decimals = cash ? fraction : fraction.replace(/0+$/, '')
  return (
    sign +
    (grouped ? BigInt(whole).toLocaleString(LOCALE) : whole) +
    (decimals ? '.' + decimals : '')
  )
}

export function displayAmount(value: bigint | null, cash: boolean, signed = false) {
  if (value === null) return '—'
  return (signed && value > 0n ? '+' : '') + decimal(value, cash, true)
}

function readRows(text: string) {
  if (/[\0\uFFFD]/.test(text)) throw new Error('Save the file as a UTF-8 CSV and try again.')
  try {
    return parse(text, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 32768,
      to: MAX_ROWS + 2,
    })
  } catch (error) {
    const line = error instanceof Error && 'lines' in error ? ' near line ' + error.lines : ''
    throw new Error('Invalid CSV' + line + '. Check quotes and the number of columns in each row.')
  }
}

export function brokerPositions(text: string, report: Pick<Closing, 'date_to' | 'currency'>) {
  const [header, ...rows] = readRows(text)
  if (!rows.length) throw new Error('Add a header and at least one position to the CSV.')
  if (rows.length > MAX_ROWS) throw new Error('Use at most 5,000 positions per file.')
  const names = header.map((name) =>
    name
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_'),
  )
  if (names.includes('trade_date') || names.includes('side')) {
    throw new Error(
      'Choose a closing positions file. Trade history cannot be compared as holdings.',
    )
  }

  function column(...aliases: string[]) {
    const matches = names.filter((name) => aliases.includes(name))
    if (matches.length > 1) throw new Error('Keep only one ' + aliases[0] + ' column.')
    return names.indexOf(matches[0])
  }

  const symbol = column('ticker', 'symbol', 'code', 'asx_code')
  const units = column('quantity', 'units', 'shares', 'closing_units')
  const currency = column('currency', 'ccy')
  const date = column('as_of', 'date', 'date_to', 'as_at', 'as_of_date', 'closing_date')
  if (symbol < 0 || units < 0) throw new Error('Include ticker and quantity columns in the CSV.')

  const positions = new Map<string, bigint>()
  for (const [i, row] of rows.entries()) {
    const prefix = 'Row ' + (i + 2) + ' · '
    if (currency >= 0 && row[currency].trim().toUpperCase() !== report.currency) {
      throw new Error(
        prefix + 'Expected currency ' + report.currency + '. Choose one currency per file.',
      )
    }
    if (date >= 0 && row[date].trim() !== report.date_to) {
      throw new Error(prefix + 'Expected closing date ' + report.date_to + ' (YYYY-MM-DD).')
    }
    const code = row[symbol].trim().toUpperCase()
    const ticker = report.currency === 'AUD' ? code.replace(/\.AX$/, '') : code
    if (!/^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(ticker)) throw new Error(prefix + 'Check the ticker.')
    if (positions.has(ticker))
      throw new Error(
        prefix + 'Duplicate ticker ' + ticker + '. Combine holdings into one row per ticker.',
      )
    const error = prefix + 'Use a non-negative quantity with up to six decimal places.'
    const quantity = amount(row[units], UNIT_PLACES, error)
    if (quantity < 0n) throw new Error(error)
    positions.set(ticker, quantity)
  }
  return positions
}

function compare(ticker: string | null, portfolio: bigint | null, broker: bigint): ComparisonRow {
  if (portfolio === null)
    return { ticker, portfolio, broker, difference: null, status: 'Check ledger' }
  const difference = broker - portfolio
  let status: Status = 'Different'
  if (difference === 0n) status = 'Match'
  else if (ticker && portfolio === 0n) status = 'Broker only'
  else if (ticker && broker === 0n) status = 'PortView only'
  return { ticker, portfolio, broker, difference, status }
}

export function reconcile(
  report: Closing,
  positions: Map<string, bigint> | undefined,
  cash: string,
) {
  const rows: ComparisonRow[] = []
  if (cash.trim()) {
    const local = report.closing.cash
    rows.push(
      compare(
        null,
        local === null ? null : amount(local, CASH_PLACES, 'Check the statement balance.'),
        amount(cash, CASH_PLACES, 'Enter broker cash as an amount with up to two decimal places.'),
      ),
    )
  }
  if (positions) {
    const holdings = new Map(report.positions.map((row) => [row.ticker, row]))
    const tickers = new Set([...holdings.keys(), ...positions.keys()])
    for (const ticker of tickers) {
      const holding = holdings.get(ticker)
      const local = holding?.oversold
        ? null
        : amount(holding?.closing.quantity ?? '0', UNIT_PLACES, 'Check the statement quantity.')
      const broker = positions.get(ticker) ?? 0n
      if (local === 0n && broker === 0n) continue
      rows.push({ ...compare(ticker, local, broker), name: holding?.name })
    }
  }
  return rows.sort(
    (a, b) =>
      Number(a.status === 'Match') - Number(b.status === 'Match') ||
      (a.ticker ?? '').localeCompare(b.ticker ?? ''),
  )
}

export function filterBalances(
  rows: ComparisonRow[],
  currency: string,
  { query, status, balance }: ComparisonFilters,
) {
  const term = query.trim().toUpperCase()
  const symbol = currency === 'AUD' ? term.replace(/^(.+)\.AX$/, '$1') : term
  return rows.filter((row) => {
    const kind = row.ticker === null ? 'cash' : 'positions'
    if (balance !== 'all' && balance !== kind) return false
    if (status === 'review' && row.status === 'Match') return false
    if (status !== 'all' && status !== 'review' && status !== row.status) return false
    if (!term) return true
    if (row.ticker === null) return ('CASH ' + currency).includes(term)
    return row.ticker.includes(symbol) || row.name?.toUpperCase().includes(term)
  })
}

function csvText(value: string) {
  const formula = /^\s*[=+@＝＋－＠-]/.test(value)
  if (!formula && !/[",\r\n]/.test(value)) return value
  return '"' + (formula ? '\t' : '') + value.replaceAll('"', '""') + '"'
}

export function differencesCsv(
  { date_to, currency }: Pick<Closing, 'date_to' | 'currency'>,
  rows: ComparisonRow[],
) {
  const lines = ['as_of,currency,balance_type,ticker,name,portview,broker,difference,status']
  for (const row of rows) {
    if (row.status === 'Match') continue
    const cash = row.ticker === null
    lines.push(
      [
        csvText(date_to),
        csvText(currency),
        cash ? 'cash' : 'units',
        csvText(row.ticker ?? ''),
        csvText(row.name ?? ''),
        row.portfolio === null ? '' : decimal(row.portfolio, cash),
        decimal(row.broker, cash),
        row.difference === null ? '' : decimal(row.difference, cash),
        row.status,
      ].join(','),
    )
  }
  return lines.join('\r\n') + '\r\n'
}
