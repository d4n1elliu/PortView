import { Link } from 'react-router'

import type { LibraryDocument, LibraryPage } from '../../api/research'
import TickerLink from '../../components/TickerLink'
import DataTable, { type Column } from '../../components/ui/DataTable'
import { formatCount, formatDate, formatDateTime } from '../../lib/format'
import { TEXT_LINK } from '../../lib/styles'
import { researchDocumentPath } from '../../routes'
import { FileIcon } from './FileFormat'
import Highlight from './Highlight'
import { COLUMNS, librarySearch, type LibrarySort } from './library'
import type { Library } from './useLibrary'

function DocumentTitle({
  item,
  search,
  term,
}: {
  item: LibraryDocument
  search: string
  term: string
}) {
  const origin = { librarySearch: search }
  const excerpt = item.excerpt ?? ''
  const preview = /\.md$/i.test(item.file_name)
    ? excerpt.replace(/^#{1,6} +/gm, '').replace(/^([^\n]+)\n+\1(?=\s)/i, '$1')
    : excerpt
  return (
    <div className="flex min-w-0 items-start gap-3 wrap-anywhere">
      <FileIcon file={item.file_name} />
      <div className="min-w-0">
        <Link
          id={'document-' + item.id}
          to={researchDocumentPath(item.id)}
          state={origin}
          className="rounded text-sm leading-5 font-semibold text-blue-800 underline-offset-4 hover:underline"
        >
          {item.title}
        </Link>
        <p className="mt-0.5 text-xs text-slate-600">{item.file_name}</p>
        {item.match_position !== null && (
          <div className="mt-2 border-l-2 border-blue-300 pl-3 text-sm text-slate-700">
            <p className="line-clamp-3">
              <Highlight text={preview} term={term} />
            </p>
            <Link
              to={researchDocumentPath(item.id, item.match_position)}
              id={'match-' + item.id}
              state={{ ...origin, fromMatch: true }}
              className={TEXT_LINK + ' mt-1 inline-block rounded text-xs'}
            >
              View passage {item.match_position} <span className="sr-only">in {item.title}</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

function Security({ ticker }: { ticker: string }) {
  return (
    <span className="text-sm text-blue-800 [&_a]:font-semibold">
      <TickerLink ticker={ticker} />
    </span>
  )
}

function Uploaded({ item }: { item: LibraryDocument }) {
  return <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
}

function DocumentDate({ item }: { item: LibraryDocument }) {
  return <time dateTime={item.document_date}>{formatDate(item.document_date)}</time>
}

export default function LibraryResults({ library, page }: { library: Library; page: LibraryPage }) {
  const { view, layout, sort, sortBy } = library
  const search = librarySearch(view)
  if (layout === 'Cards') {
    return (
      <ul
        aria-label="Research documents"
        className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-5 sm:py-4 lg:grid-cols-3"
      >
        {page.items.map((item) => (
          <li
            key={item.id}
            className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm wrap-anywhere shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-slate-600">
              <Security ticker={item.ticker} />
              <DocumentDate item={item} />
            </div>
            <DocumentTitle item={item} search={search} term={view.q} />
            <div className="mt-auto flex flex-wrap items-end justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="min-w-0">
                <p className="mb-0.5 font-medium text-slate-800">
                  <span className="sr-only">Uploaded by </span>
                  {item.uploaded_by}
                </p>
                <Uploaded item={item} />
              </div>
              <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700">
                {formatCount(item.chunk_count, 'passage', 'passages')}
              </span>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  const columns: Column<LibraryDocument>[] = [
    {
      header: COLUMNS.title,
      sortKey: 'title',
      className: 'w-2/5 min-w-64 max-w-md',
      render: (item) => <DocumentTitle item={item} search={search} term={view.q} />,
    },
    {
      header: COLUMNS.ticker,
      sortKey: 'ticker',
      render: (item) => <Security ticker={item.ticker} />,
    },
    {
      header: COLUMNS.document_date,
      sortKey: 'document_date',
      className: 'whitespace-nowrap',
      render: (item) => <DocumentDate item={item} />,
    },
    {
      header: COLUMNS.chunk_count,
      sortKey: 'chunk_count',
      align: 'right',
      render: (item) => item.chunk_count,
    },
    {
      header: COLUMNS.uploaded_by,
      sortKey: 'uploaded_by',
      className: 'min-w-32 wrap-anywhere text-slate-700',
      render: (item) => item.uploaded_by,
    },
    {
      header: COLUMNS.created_at,
      sortKey: 'created_at',
      className: 'whitespace-nowrap text-slate-700',
      render: (item) => <Uploaded item={item} />,
    },
  ]
  return (
    <DataTable
      compactHeaders
      label="Research documents"
      columns={columns}
      rows={page.items}
      getRowKey={(item) => item.id}
      sort={sort}
      onSort={(key) => sortBy(key as LibrarySort)}
    />
  )
}
