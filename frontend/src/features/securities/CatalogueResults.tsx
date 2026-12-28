import { Link, useLocation } from 'react-router'

import type { CatalogueAction, CatalogueEntry } from '../../api/securities'
import Badge from '../../components/ui/Badge'
import DataTable, { type Column } from '../../components/ui/DataTable'
import { formatCurrency, formatDate, NO_VALUE } from '../../lib/format'
import { FOCUS_OUTLINE } from '../../lib/styles'
import { securityPath } from '../../routes'
import { COLUMNS, type CatalogueSort, type CatalogueView } from './catalogue'

const LABEL = 'Securities in the catalogue'

interface Props {
  rows: CatalogueEntry[]
  cards: boolean
  sort: CatalogueView['sort']
  onSort: (key: CatalogueSort) => void
  onAction?: (action: CatalogueAction) => void
  refreshing: boolean
  search: string
}

function status(row: CatalogueEntry) {
  if (row.archived_at) return <Badge tone="neutral">Archived</Badge>
  switch (row.price_status) {
    case 'current':
      return <Badge tone="positive">Current</Badge>
    case 'stale':
      return <Badge tone="warning">Stale</Badge>
    case 'missing':
      return <Badge tone="negative">Missing</Badge>
  }
}

function price(row: CatalogueEntry) {
  return row.close == null ? NO_VALUE : formatCurrency(row.close, row.currency, 6)
}

function priceDate(row: CatalogueEntry) {
  return row.price_date ? (
    <time dateTime={row.price_date}>{formatDate(row.price_date)}</time>
  ) : (
    NO_VALUE
  )
}

export default function CatalogueResults({
  rows,
  cards,
  sort,
  onSort,
  onAction,
  refreshing,
  search,
}: Props) {
  const { state: origin } = useLocation()
  const catalogue = { search, fromQuality: origin?.fromQuality, fromSetup: origin?.fromSetup }

  function ticker(row: CatalogueEntry) {
    if (row.archived_at) return <span className="font-semibold">{row.ticker}</span>
    return (
      <Link
        id={'security-' + row.ticker}
        to={securityPath(row.ticker)}
        state={{ catalogue }}
        className={
          'inline-flex min-h-8 items-center rounded font-semibold text-blue-800 underline-offset-4 hover:underline max-sm:-my-1 max-sm:min-h-11 ' +
          FOCUS_OUTLINE
        }
      >
        {row.ticker}
      </Link>
    )
  }

  function actions(row: CatalogueEntry) {
    if (!onAction) return null

    function button(type: 'edit' | 'archive' | 'restore', label: string) {
      return (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={label + ' ' + row.ticker}
          disabled={refreshing}
          onClick={() => onAction?.({ type, row })}
          className={
            'rounded-lg px-2.5 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed ' +
            FOCUS_OUTLINE +
            (cards ? ' min-h-11 flex-1 border border-slate-300' : ' min-h-9 max-sm:min-h-11')
          }
        >
          {label}
        </button>
      )
    }
    return (
      <div className={cards ? 'flex gap-2' : '-ml-2.5 flex'}>
        {row.archived_at ? (
          button('restore', 'Restore')
        ) : (
          <>
            {button('edit', 'Edit')}
            {!row.benchmark && button('archive', 'Archive')}
          </>
        )}
      </div>
    )
  }

  if (cards) {
    return (
      <ul
        aria-label={LABEL}
        className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-5 sm:py-4 lg:grid-cols-3"
      >
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm wrap-anywhere shadow-xs"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <div className="flex flex-wrap items-center gap-2 text-base">
                  {ticker(row)}
                  {row.benchmark && <Badge tone="neutral">Benchmark</Badge>}
                </div>
                {status(row)}
              </div>
              <p className="font-medium">{row.name}</p>
              <p className="mt-1 text-xs text-slate-600">
                {row.sector} · {row.asset_class}
              </p>
            </div>
            <dl className="mt-auto flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3 tabular-nums">
              <div>
                <dt className="text-xs text-slate-600">Latest close · {row.currency}</dt>
                <dd className="mt-1 font-semibold">{price(row)}</dd>
              </div>
              <div className="text-right">
                <dt className="text-xs text-slate-600">Price date</dt>
                <dd className="mt-1">{priceDate(row)}</dd>
              </div>
            </dl>
            {actions(row)}
          </li>
        ))}
      </ul>
    )
  }

  const columns: Column<CatalogueEntry>[] = [
    { header: COLUMNS.ticker, sortKey: 'ticker', render: ticker },
    {
      header: COLUMNS.name,
      sortKey: 'name',
      className: 'min-w-44 max-w-72 wrap-anywhere',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {row.name}
          {row.benchmark && <Badge tone="neutral">Benchmark</Badge>}
        </div>
      ),
    },
    {
      header: COLUMNS.sector,
      sortKey: 'sector',
      className: 'min-w-28 max-w-44 wrap-anywhere text-slate-700',
      render: (row) => row.sector,
    },
    {
      header: COLUMNS.asset_class,
      sortKey: 'asset_class',
      className: 'max-w-40 wrap-anywhere text-slate-700',
      render: (row) => row.asset_class,
    },
    {
      header: COLUMNS.close,
      sortKey: 'close',
      align: 'right',
      render: (row) => (
        <span className="font-medium">
          {price(row)}
          {row.close != null && (
            <span className="ml-1 text-xs font-normal text-slate-600">{row.currency}</span>
          )}
        </span>
      ),
    },
    {
      header: COLUMNS.price_date,
      sortKey: 'price_date',
      align: 'right',
      className: 'text-slate-700',
      render: priceDate,
    },
    { header: 'Status', render: status },
  ]
  if (onAction) columns.push({ header: 'Actions', render: actions })

  return (
    <DataTable
      label={LABEL}
      rows={rows}
      getRowKey={(row) => row.id}
      columns={columns}
      compactHeaders
      sort={sort}
      onSort={(key) => onSort(key as CatalogueSort)}
    />
  )
}
