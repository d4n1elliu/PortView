import { useState } from 'react'

import { TEXT_INPUT } from '../../lib/styles'
import { researchDocumentPath } from '../../routes'

export default function PassageLink({ id, position }: { id: number; position: number }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  const link = new URL(researchDocumentPath(id, position), window.location.origin).href

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={copy}
        onBlur={() => {
          if (status === 'copied') setStatus('idle')
        }}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:min-h-10"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <path d="m8 7 3-3a3.54 3.54 0 1 1 5 5l-3 3m-1 1-3 3a3.54 3.54 0 1 1-5-5l3-3m0 5 6-6" />
        </svg>
        <span aria-live="polite">{status === 'copied' ? 'Copied' : 'Copy link'}</span>{' '}
        <span className="sr-only">to passage {position}</span>
      </button>
      {status === 'manual' && (
        <label className="w-full text-sm">
          Copy this link to passage {position}
          <input
            className={TEXT_INPUT + ' mt-1'}
            value={link}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </>
  )
}
