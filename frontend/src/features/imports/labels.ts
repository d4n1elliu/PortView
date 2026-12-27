export const ledgerLabels = {
  cash: {
    name: 'Cash',
    unit: 'transfer',
    list: 'Transfers in file',
    effect: 'cash balances',
    template: '/cash-transfers-template.csv',
    help: 'Include only deposits and withdrawals. Trades, dividends and distributions already appear in cash activity. No money will move.',
    columns:
      'Use YYYY-MM-DD, deposit or withdrawal, and a positive amount with up to two decimal places. The reference is optional.',
    matches:
      'PortView skips matches on date, type, currency, amount and reference. Use a different reference for a separate transfer.',
  },
  income: {
    name: 'Income',
    unit: 'payment',
    list: 'Payments in file',
    effect: 'income, cash balances and total returns',
    template: '/income-payments-template.csv',
    help: 'Enter the net dividend or distribution for the whole position. PortView adds it to cash automatically. Do not also record it as a deposit.',
    columns:
      'Use the ticker, payment date (YYYY-MM-DD), dividend or distribution, and a positive amount with up to two decimal places. A blank currency uses the security’s currency. Record a purchase on or before the payment date first.',
    matches: 'PortView skips matches on ticker, payment date, type and net amount.',
  },
} as const
