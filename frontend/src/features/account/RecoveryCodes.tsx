import { useEffect, useRef, useState } from 'react'

import Button from '../../components/ui/Button'
import { MUTED_TEXT } from '../../lib/styles'

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [message, setMessage] = useState('')
  const intro = useRef<HTMLParagraphElement>(null)
  const single = codes.length === 1

  useEffect(() => {
    intro.current?.focus()
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setMessage(single ? 'Code copied.' : 'Codes copied.')
    } catch {
      setMessage('Select the text and copy it manually.')
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <p ref={intro} tabIndex={-1}>
        {single
          ? 'You’re signed in. Save this replacement for the code you just used. Your other codes still work.'
          : 'Save these codes in a password manager or another safe place. Each one works once, after you enter your password.'}
      </p>
      <ul
        aria-label="Recovery codes"
        className="grid max-w-3xl gap-2 font-mono text-xs leading-5 sm:text-sm md:grid-cols-2"
      >
        {codes.map((code) => (
          <li
            key={code}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-center font-medium tracking-wide wrap-anywhere only:col-span-full"
          >
            <code className="select-all">{code}</code>
          </li>
        ))}
      </ul>
      <p className={MUTED_TEXT}>
        {single
          ? 'If you lost your passkey, use a recovery code in Account to turn off two-factor authentication, then set up a new passkey.'
          : 'Once you leave this screen, you’ll need to generate new codes if you lose your copy.'}
      </p>
      <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:grow">
        <Button variant="secondary" onClick={copy}>
          {single ? 'Copy code' : 'Copy codes'}
        </Button>
        <Button onClick={onDone}>{single ? 'Continue' : 'I’ve saved my codes'}</Button>
        <span role="status" className={MUTED_TEXT}>
          {message}
        </span>
      </div>
    </div>
  )
}

export default RecoveryCodes
