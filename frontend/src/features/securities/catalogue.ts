import type { CatalogueEntry } from '../../api/securities'
import { PAGE_SIZE } from '../../config'
import { sortRows } from '../../hooks/useSortedRows'
import type { SortBy } from '../../lib/sorting'

export const VIEWS = {
  active: 'Active securities',
  review: 'Missing or stale prices',
  current: 'Current prices',
  stale: 'Stale prices',
  missing: 'Missing prices',
  archived: 'Archived',
}

export const COLUMNS = {
  ticker: 'Ticker',
  name: 'Security',
  sector: 'Sector',
  asset_class: 'Asset class',
  close: 'Latest close',
  price_date: 'Price date',
}

export type CatalogueStatus = keyof typeof VIEWS
export type CatalogueSort = keyof typeof COLUMNS

export const CLEAR_FILTERS = { q: '', sector: '', asset_class: '', status: 'active' } as const

export interface CatalogueView {
  q: string
  sector: string
  asset_class: string
  status: CatalogueStatus
  sort: SortBy<CatalogueSort>
  page: number
  layout: 'Cards' | 'Table' | ''
}

export function readCatalogue(search: string, ticker = ''): CatalogueView {
  const params = new URLSearchParams(search)
  const status = params.get('status')
  const key = params.get('sort')
  const page = params.get('page') ?? ''
  const layout = params.get('layout')
  return {
    q: (params.get('q') ?? ticker).replaceAll('\0', '').slice(0, 200),
    sector: (params.get('sector') ?? '').slice(0, 100),
    asset_class: (params.get('asset_class') ?? '').slice(0, 50),
    status: status && Object.hasOwn(VIEWS, status) ? (status as CatalogueStatus) : 'active',
    sort: {
      key: key && Object.hasOwn(COLUMNS, key) ? (key as CatalogueSort) : 'ticker',
      direction: params.get('order') === 'desc' ? 'descending' : 'ascending',
    },
    page: /^[1-9]\d{0,7}$/.test(page) ? Number(page) : 1,
    layout: layout === 'cards' ? 'Cards' : layout === 'table' ? 'Table' : '',
  }
}

export function catalogueSearch(view: CatalogueView) {
  const params = new URLSearchParams()
  for (const key of ['q', 'sector', 'asset_class'] as const) {
    if (view[key]) params.set(key, view[key])
  }
  if (view.status !== 'active') params.set('status', view.status)
  if (view.sort.key !== 'ticker') params.set('sort', view.sort.key)
  if (view.sort.direction === 'descending') params.set('order', 'desc')
  if (view.page > 1) params.set('page', String(view.page))
  if (view.layout) params.set('layout', view.layout.toLowerCase())
  return params.size ? '?' + params : ''
}

const sortColumns = (Object.keys(COLUMNS) as CatalogueSort[]).map((key) => ({
  header: COLUMNS[key],
  sortKey: key,
  sortValue: (row: CatalogueEntry) =>
    key === 'close' && row.close != null ? Number(row.close) : row[key],
}))

function matches(row: CatalogueEntry, status: CatalogueStatus) {
  if (row.archived_at) return status === 'archived'
  if (status === 'review') return row.price_status !== 'current'
  return status === 'active' || row.price_status === status
}

export function catalogueResults(entries: CatalogueEntry[], view: CatalogueView) {
  const query = view.q.trim().toLowerCase().replace(/\.ax$/, '')
  const scoped = entries.filter(
    (row) =>
      (!view.sector || row.sector === view.sector) &&
      (!view.asset_class || row.asset_class === view.asset_class) &&
      (!query ||
        [row.ticker, row.name, row.sector, row.asset_class].some((value) =>
          value.toLowerCase().includes(query),
        )),
  )
  const counts = { active: 0, current: 0, stale: 0, missing: 0, archived: 0 }
  for (const row of scoped) {
    if (row.archived_at) counts.archived++
    else {
      counts.active++
      counts[row.price_status]++
    }
  }
  const rows = sortRows(
    scoped.filter((row) => matches(row, view.status)),
    sortColumns,
    view.sort,
  )
  const page = Math.min(view.page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)))
  const offset = (page - 1) * PAGE_SIZE
  return { counts, total: rows.length, page, offset, rows: rows.slice(offset, offset + PAGE_SIZE) }
}
