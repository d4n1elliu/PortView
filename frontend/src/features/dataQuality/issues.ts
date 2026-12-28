import type { QualityIssue, QualityReport } from './api'
import { categories, issueKey, issueTypes, type Filters, type Review } from './review'

export const PAGE_SIZE = 10
export const CLEAR_FILTERS: Filters = {
  category: 'All',
  currency: '',
  priority: undefined,
  query: '',
  returnsOnly: false,
  offset: 0,
}

export type View = Omit<Review, 'reviewed'> & { reviewed?: string }

export function readView(origin?: Partial<Review> | null): View {
  const { category, currency, priority, query, offset, reviewed } = origin ?? {}
  return {
    category: category && categories.includes(category) ? category : 'All',
    currency: typeof currency === 'string' ? currency : '',
    priority: priority === 'Critical' || priority === 'Warning' ? priority : undefined,
    query: typeof query === 'string' ? query.slice(0, 120) : '',
    returnsOnly: origin?.returnsOnly === true,
    offset: offset && Number.isSafeInteger(offset) && offset > 0 ? offset : 0,
    fromSetup: origin?.fromSetup === true,
    reviewed: typeof reviewed === 'string' ? reviewed : undefined,
    secondary: origin?.secondary === true,
  }
}

function matches(issue: QualityIssue, query: string) {
  if (!query) return true
  if (query.endsWith('.ax'))
    return 'ticker' in issue && issue.ticker.toLowerCase() + '.ax' === query
  const { category, label } = issueTypes[issue.kind]
  const fields = [issue.currency, category, label, issue.kind.replace('_', ' ')]
  if ('ticker' in issue) fields.push(issue.ticker)
  if ('name' in issue) fields.push(issue.name)
  if (issue.kind === 'oversold') fields.push('#' + issue.trade_id)
  return fields.some((field) => field.toLowerCase().includes(query))
}

function issueDate(issue: QualityIssue) {
  switch (issue.kind) {
    case 'cash_shortfall':
      return issue.first_shortfall_on
    case 'oversold':
      return issue.trade_date
    case 'missing_deposit':
      return issue.first_trade_on
    default:
      return issue.price_date ?? ''
  }
}

export function issueResults(report: QualityReport, view: View) {
  const currency = report.currencies.includes(view.currency) ? view.currency : ''
  const query = view.query?.trim().toLowerCase() ?? ''
  const totals = { Critical: 0, Warning: 0 }
  const counts = { All: 0, Cash: 0, Trades: 0, Prices: 0 }
  const matching: QualityIssue[] = []
  for (const issue of report.issues) {
    const { priority, category } = issueTypes[issue.kind]
    totals[priority]++
    if (currency && issue.currency !== currency) continue
    if (view.priority && view.priority !== priority) continue
    if (view.returnsOnly && issue.kind === 'missing_deposit') continue
    if (!matches(issue, query)) continue
    counts.All++
    counts[category]++
    if (view.category === 'All' || view.category === category) matching.push(issue)
  }
  matching.sort(
    (a, b) =>
      issueTypes[a.kind].order - issueTypes[b.kind].order ||
      issueDate(a).localeCompare(issueDate(b)),
  )
  const total = matching.length
  const index = view.reviewed
    ? matching.findIndex((issue) => issueKey(issue) === view.reviewed)
    : -1
  const position = index >= 0 ? index : Math.min(view.offset, Math.max(0, total - 1))
  const offset = Math.floor(position / PAGE_SIZE) * PAGE_SIZE
  return {
    currency,
    totals,
    counts,
    total,
    offset,
    includesReviewed: index >= 0,
    page: matching.slice(offset, offset + PAGE_SIZE),
  }
}
