import type { Holding } from '../api/types'
import { LOCALE } from '../config'
import { formatDate, NO_VALUE } from '../lib/format'
import { profitColour } from '../lib/profit'

type Price = Pick<Holding, 'day_change' | 'previous_price_date' | 'price_date' | 'price_status'>

const changeFormat = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  signDisplay: 'exceptZero',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export default function DayChange({ price }: { price: Price }) {
  const { day_change, previous_price_date, price_date, price_status } = price
  if (day_change == null || !previous_price_date || !price_date || price_status !== 'current')
    return NO_VALUE
  const period = formatDate(previous_price_date) + ' to ' + formatDate(price_date)
  const amount = Number(day_change)
  const tone =
    amount > 0 ? 'bg-emerald-50' : amount < 0 ? 'bg-red-50' : 'bg-slate-100 text-slate-800'
  return (
    <span
      title={period}
      className={
        'relative inline-block rounded-md px-2 py-1 text-xs font-semibold tabular-nums ' +
        tone +
        ' ' +
        profitColour(amount)
      }
    >
      {changeFormat.format(amount)}
      <span className="sr-only"> from {period}</span>
    </span>
  )
}
