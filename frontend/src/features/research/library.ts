import type { LibraryQuery } from '../../api/research'
import { PAGE_SIZE } from '../../config'
import { parseDate, toIsoDate } from '../../lib/dates'

export type FileFormat = NonNullable<LibraryQuery['format']>
export type LibrarySort = NonNullable<LibraryQuery['sort']>
export const COLUMNS = {
  document_date: 'Document date',
  title: 'Title',
  ticker: 'Ticker',
  chunk_count: 'Passages',
  uploaded_by: 'Uploaded by',
  created_at: 'Uploaded',
} satisfies Record<LibrarySort, string>

export interface LibraryView {
  q: string
  ticker: string
  date_from: string
  date_to: string
  format: FileFormat | ''
  sort: LibrarySort
  order: 'asc' | 'desc'
  page: number
  layout: 'Cards' | 'Table' | ''
}

export const CLEAR_FILTERS = { q: '', ticker: '', date_from: '', date_to: '', format: '' } as const

function date(value: string | null) {
  return value && /^\d{4}-\d\d-\d\d$/.test(value) && toIsoDate(parseDate(value)) === value
    ? value
    : ''
}

export function readLibrary(search: string): LibraryView {
  const params = new URLSearchParams(search)
  const ticker = params.get('ticker')?.toUpperCase() ?? ''
  const format = params.get('format')
  const sort = params.get('sort')
  const page = params.get('page') ?? ''
  const layout = params.get('layout')
  return {
    q: (params.get('q') ?? '').replaceAll('\0', '').slice(0, 200).trim(),
    ticker: /^[A-Z0-9]{1,12}$/.test(ticker) ? ticker : '',
    date_from: date(params.get('date_from')),
    date_to: date(params.get('date_to')),
    format: format === 'pdf' || format === 'md' || format === 'txt' ? format : '',
    sort: sort && Object.hasOwn(COLUMNS, sort) ? (sort as LibrarySort) : 'document_date',
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
    page: /^[1-9]\d{0,7}$/.test(page) ? Number(page) : 1,
    layout: layout === 'cards' ? 'Cards' : layout === 'table' ? 'Table' : '',
  }
}

function filters(view: LibraryView) {
  const params = new URLSearchParams()
  for (const key of ['q', 'ticker', 'date_from', 'date_to', 'format'] as const) {
    if (view[key]) params.set(key, view[key])
  }
  if (view.sort !== 'document_date') params.set('sort', view.sort)
  if (view.order !== 'desc') params.set('order', view.order)
  return params
}

export function librarySearch(view: LibraryView) {
  const params = filters(view)
  if (view.page > 1) params.set('page', String(view.page))
  if (view.layout) params.set('layout', view.layout.toLowerCase())
  return params.size ? '?' + params : ''
}

export function libraryRequest(view: LibraryView) {
  const params = filters(view)
  params.set('limit', String(PAGE_SIZE))
  params.set('offset', String((view.page - 1) * PAGE_SIZE))
  return params.toString()
}
