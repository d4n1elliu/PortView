import { formatCurrency } from '../../lib/format'
import type { Payment, PaymentSort } from './api'

export const PAYMENT_COLUMNS = {
  paid_on: 'Paid on',
  ticker: 'Ticker',
  kind: 'Type',
  amount: 'Net cash',
} satisfies Record<PaymentSort, string>

export function netCash({ amount, currency }: Payment) {
  const value = formatCurrency(amount, currency)
  return value.includes(currency) ? value : currency + ' ' + value
}
