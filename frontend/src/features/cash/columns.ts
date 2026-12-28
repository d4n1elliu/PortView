import type { CashSort } from './api'

export const CASH_COLUMNS = {
  effective_date: 'Date',
  kind: 'Type',
  reference: 'Reference',
  amount: 'Amount',
  balance: 'Balance after entry',
} satisfies Record<CashSort, string>
