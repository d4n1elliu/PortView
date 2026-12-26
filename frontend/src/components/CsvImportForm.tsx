import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

import { messageFrom } from '../api/client'
import { rowErrorsFrom } from '../api/imports'
import type { ImportResult, ImportRowError } from '../api/types'
import { formatCount } from '../lib/format'
import { FILE_INPUT } from '../lib/styles'
import Alert from './Alert'
import Button from './Button'

type ImportState =
  | { status: 'idle' }
  | { status: 'uploading' }
  | { status: 'success'; imported: number; fileName: string }
  | { status: 'error'; message: string; rowErrors: ImportRowError[] }

interface CsvImportFormProps {
  upload: (file: File) => Promise<ImportResult>
  /** What one imported row is called, for the success message. */
  singular: string
  plural: string
  onImported: () => void
  children?: ReactNode
}

function CsvImportForm({ upload, singular, plural, onImported, children }: CsvImportFormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [state, setState] = useState<ImportState>({ status: 'idle' })
  const fileInput = useRef<HTMLInputElement>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!file) return

    setState({ status: 'uploading' })
    try {
      const result = await upload(file)
      setState({ status: 'success', imported: result.imported, fileName: file.name })
      // Clear the picker so the same file is not uploaded twice by accident.
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
      onImported()
    } catch (error) {
      setState({
        status: 'error',
        message: messageFrom(error, 'The upload failed.'),
        rowErrors: rowErrorsFrom(error),
      })
    }
  }

  const uploading = state.status === 'uploading'

  return (
    <div className="space-y-4">
      {children}

      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          aria-label="CSV file"
          disabled={uploading}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            setState({ status: 'idle' })
          }}
          className={FILE_INPUT}
        />
        <Button type="submit" disabled={!file || uploading}>
          {uploading ? 'Uploading…' : 'Upload'}
        </Button>
      </form>

      {state.status === 'success' && (
        <Alert variant="success">
          Imported {formatCount(state.imported, singular, plural)} from {state.fileName}.
        </Alert>
      )}

      {state.status === 'error' && (
        <Alert variant="error">
          <p className="font-medium">{state.message}</p>
          {state.rowErrors.length > 0 && (
            <ul className="mt-2 space-y-1">
              {state.rowErrors.map((rowError, index) => (
                <li key={index}>
                  <span className="font-medium">
                    Row {rowError.row}, {rowError.column}:
                  </span>{' '}
                  {rowError.message}
                </li>
              ))}
            </ul>
          )}
        </Alert>
      )}
    </div>
  )
}

export default CsvImportForm
