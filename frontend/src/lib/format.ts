import { DEFAULT_CURRENCY, LOCALE } from '../config'
import { parseDate } from './dates'

export const UNIT_PRICE_DECIMALS = 4

export const NO_VALUE = '—'

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const PERCENT_OPTIONS = {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
} as const

const percentFormatter = new Intl.NumberFormat(LOCALE, PERCENT_OPTIONS)

const signedPercentFormatter = new Intl.NumberFormat(LOCALE, {
  ...PERCENT_OPTIONS,
  signDisplay: 'exceptZero',
})

const pointsFormatter = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})

export function formatPoints(fraction: number): string {
  return pointsFormatter.format(fraction * 100) + ' pp'
}

const quantityFormatter = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 6 })

const moneyFormats = new Map<string, Intl.NumberFormat>()

function moneyFormatter(
  currency: string,
  mode: 'amount' | 'compact' | 'profit',
  maximumFractionDigits?: number,
  minimumFractionDigits?: number,
) {
  const key = `${currency}:${mode}:${maximumFractionDigits}:${minimumFractionDigits}`
  const cached = moneyFormats.get(key)
  if (cached) return cached

  const format = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    maximumFractionDigits,
    minimumFractionDigits,
    notation: mode === 'compact' ? 'compact' : 'standard',
    signDisplay: mode === 'profit' ? 'exceptZero' : 'auto',
  })
  if (moneyFormats.size >= 64) moneyFormats.clear()
  moneyFormats.set(key, format)
  return format
}

function isMoneyValue(value: string | number): value is number | Intl.StringNumericLiteral {
  return !Number.isNaN(Number(value))
}

/** Format a date-only value such as "2026-03-16" as "16 Mar 2026". */
export function formatDate(isoDate: string): string {
  const date = parseDate(isoDate)
  return Number.isNaN(date.getTime()) ? isoDate : dateFormatter.format(date)
}

export function formatDateTime(isoDateTime: string): string {
  const moment = new Date(isoDateTime)
  return Number.isNaN(moment.getTime()) ? isoDateTime : dateTimeFormatter.format(moment)
}

/**
 * Format money, for example "$1,234.50". Pass a larger `maxDecimals` for
 * unit prices, which can be quoted in fractions of a cent. Pass `minDecimals`
 * to always show at least that many.
 */
export function formatCurrency(
  value: string | number,
  currency = DEFAULT_CURRENCY,
  maxDecimals = 2,
  minDecimals = 2,
): string {
  if (!isMoneyValue(value)) return String(value)
  return moneyFormatter(currency, 'amount', maxDecimals, minDecimals).format(value)
}

/** Format money in short form for a chart axis, such as "$150K". */
export function formatCompactCurrency(value: number, currency = DEFAULT_CURRENCY): string {
  return moneyFormatter(currency, 'compact').format(value)
}

/** Format a profit or loss with its sign, such as "+$812.59" or "-$120.00". */
export function formatProfit(value: string | number, currency = DEFAULT_CURRENCY): string {
  if (!isMoneyValue(value)) return String(value)
  return moneyFormatter(currency, 'profit').format(value)
}

/** Format a fraction as a percentage, so 0.0886 becomes "8.9%". */
export function formatPercent(fraction: number): string {
  return percentFormatter.format(fraction)
}

/** Format a gain or loss as a percentage with its sign, such as "+8.9%" or "-2.4%". */
export function formatSignedPercent(fraction: number): string {
  return signedPercentFormatter.format(fraction)
}

/** Format a number of shares or units, for example "1,500" or "0.25". */
export function formatQuantity(value: string | number): string {
  const amount = Number(value)
  return Number.isNaN(amount) ? String(value) : quantityFormatter.format(amount)
}

/** Format a number of seconds as minutes and seconds, such as "10:42". */
export function formatTimer(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function formatCount(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** Describe which rows a page shows, for example "26–50 of 120". */
export function formatRange(offset: number, shown: number, total: number): string {
  return `${offset + 1}–${offset + shown} of ${total}`
}
