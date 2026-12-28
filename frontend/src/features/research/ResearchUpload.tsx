import { useState } from 'react'

import { uploadResearchDocument } from '../../api/research'
import { listSecurities } from '../../api/securities'
import type { ResearchDocument } from '../../api/types'
import ReviewDialog from '../../components/ReviewDialog'
import DateInput from '../../components/ui/DateInput'
import LoadError from '../../components/ui/LoadError'
import Select from '../../components/ui/Select'
import { RESEARCH_FILE_TYPES, RESEARCH_MAX_FILE_BYTES } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useToday } from '../../hooks/useToday'
import { uploadProblem } from '../../lib/research'
import { FILE_INPUT, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'

interface Props {
  initialTicker: string
  onClose: () => void
  onUploaded: (item: ResearchDocument) => void
}

function suggestedTitle(file: File | null) {
  return (
    file?.name
      .replace(/\.[^.]*$/, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .slice(0, 200) ?? ''
  )
}

export default function ResearchUpload({ initialTicker, onClose, onUploaded }: Props) {
  const today = useToday()
  const { state, reload } = useApiQuery(listSecurities)
  const tickers = state.status === 'loaded' ? state.data.map(({ ticker }) => ticker) : []
  const [file, setFile] = useState<File | null>(null)
  const [customTitle, setCustomTitle] = useState<string>()
  const [selected, setSelected] = useState(initialTicker)
  const [documentDate, setDocumentDate] = useState('')
  const ticker = tickers.includes(selected) ? selected : ''
  const title = customTitle ?? suggestedTitle(file)
  const size = RESEARCH_MAX_FILE_BYTES / (1024 * 1024)

  return (
    <ReviewDialog
      title="Upload research"
      action="Upload document"
      busyLabel="Uploading…"
      reason={false}
      fixedActions
      saveDisabled={!tickers.length}
      failureMessage="The upload failed. Please try again."
      onClose={onClose}
      onSave={async () => {
        const upload = { file, title, ticker, documentDate }
        const problem = uploadProblem(upload, today)
        if (problem) throw new Error(problem)
        onUploaded(await uploadResearchDocument(upload))
      }}
    >
      <p id="research-sharing" className={MUTED_TEXT}>
        Upload sample documents only. Anyone on your team can read this document and find it in
        research results. Leave out real client details and confidential information.
      </p>
      <div className="space-y-2 rounded-xl border border-dashed border-slate-400 bg-slate-50 p-4">
        <label htmlFor="research-file" className="font-medium">
          Research file
        </label>
        <input
          id="research-file"
          type="file"
          className={
            FILE_INPUT + ' w-full file:bg-white file:ring-1 file:ring-inset file:ring-slate-300'
          }
          aria-describedby="research-sharing file-help"
          accept={RESEARCH_FILE_TYPES.join(',')}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <p id="file-help" className="text-xs text-slate-600">
          PDF, Markdown or plain text up to {size} MB. PDFs need selectable text.
        </p>
      </div>
      <label className="flex flex-col gap-1 font-medium">
        Title
        <input
          type="text"
          value={title}
          maxLength={200}
          autoComplete="off"
          className={TEXT_INPUT + ' font-normal'}
          onChange={(e) => setCustomTitle(e.target.value)}
        />
      </label>
      {state.status === 'error' ? (
        <LoadError message={state.message} onRetry={reload} />
      ) : state.status === 'loading' ? (
        <p role="status" className={MUTED_TEXT}>
          Loading securities…
        </p>
      ) : !tickers.length ? (
        <p className={MUTED_TEXT}>Add a security to the catalogue before uploading research.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1 text-slate-700">
            Ticker
            <Select
              label="Ticker"
              allLabel="Choose a ticker"
              options={tickers}
              value={ticker}
              fullWidth
              onChange={setSelected}
            />
          </label>
          <DateInput
            label="Document date"
            max={today}
            value={documentDate}
            onChange={setDocumentDate}
            stacked
          />
        </div>
      )}
    </ReviewDialog>
  )
}
