import type { LibraryPage } from '../../api/research'
import { SUMMARY_BACKGROUND } from '../../lib/styles'
import type { FileFormat } from './library'

const formats = {
  pdf: { label: 'PDF', style: 'bg-red-50 text-red-800' },
  md: { label: 'Markdown', style: 'bg-violet-50 text-violet-800' },
  txt: { label: 'Plain text', style: 'bg-teal-50 text-teal-800' },
}

export function FileIcon({ file }: { file: string }) {
  const suffix = file.toLowerCase().split('.').pop()
  const format = suffix === 'pdf' || suffix === 'md' || suffix === 'txt' ? suffix : null
  const style = format ? formats[format].style : 'bg-slate-100 text-slate-700'
  return (
    <span
      aria-hidden="true"
      className={'relative grid h-11 w-10 shrink-0 place-items-center rounded-lg ' + style}
    >
      <svg
        viewBox="0 0 24 28"
        className="h-8 w-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      >
        <path d="M3 13V3a1.5 1.5 0 0 1 1.5-1.5H14l7 7V13m0 10v2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 25v-2M14 2v7h7" />
      </svg>
      <span className="absolute top-[21px] text-[10px] leading-none font-bold tracking-wide">
        {format?.toUpperCase() ?? 'FILE'}
      </span>
    </span>
  )
}

interface Props {
  counts?: LibraryPage['formats']
  value: FileFormat | ''
  onChange: (format: FileFormat | '') => void
}

export function FormatSummary({ counts, value, onChange }: Props) {
  return (
    <div
      role="group"
      aria-label="Filter by file type"
      aria-busy={!counts}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 shadow-sm ring-1 ring-slate-200 sm:grid-cols-4"
    >
      {(['', 'pdf', 'md', 'txt'] as const).map((kind) => {
        const selected = value === kind
        const label = kind ? formats[kind].label : 'All formats'
        const count = counts?.[kind || 'all']
        return (
          <button
            key={kind}
            type="button"
            disabled={!counts}
            aria-pressed={selected}
            onClick={() => onChange(kind)}
            className={
              'relative flex min-w-0 items-center justify-between gap-2 px-3 py-3 text-left focus-visible:-outline-offset-4 sm:px-4 sm:py-4 lg:px-6 ' +
              (selected
                ? SUMMARY_BACKGROUND + ' text-white focus-visible:outline-white'
                : 'bg-white text-slate-900 hover:bg-slate-50')
            }
          >
            <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 max-sm:w-full sm:flex-col sm:items-start">
              <span
                className={
                  'text-sm font-medium max-[23rem]:text-xs ' +
                  (selected ? 'text-slate-200' : 'text-slate-600')
                }
              >
                {label}
              </span>{' '}
              <span className="text-lg font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-2xl">
                {count === undefined ? (
                  <span aria-hidden="true">—</span>
                ) : (
                  <>
                    {count}{' '}
                    <span className="sr-only">{count === 1 ? 'document' : 'documents'}</span>
                  </>
                )}
              </span>
            </span>
            <span className="hidden md:block">
              {kind ? (
                <FileIcon file={'.' + kind} />
              ) : (
                <svg
                  aria-hidden="true"
                  className={'size-8 ' + (selected ? 'text-blue-200' : 'text-blue-700')}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 4h4v16H3zM7 4h4v16H7zM13 5l4-1 4 15-4 1zM3 8h8M3 16h8" />
                </svg>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
