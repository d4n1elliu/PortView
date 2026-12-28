import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { ACTION_BUTTON, MUTED_TEXT } from '../lib/styles'
import { ROUTES } from '../routes'

export default function AuditNote({ children }: { children: ReactNode }) {
  return (
    <div className={MUTED_TEXT + ' flex flex-wrap items-center gap-x-3 gap-y-2'}>
      <p className="min-w-0 flex-auto basis-60 wrap-anywhere">{children}</p>
      <Link to={ROUTES.trades + '#audit'} className={ACTION_BUTTON}>
        Audit history
      </Link>
    </div>
  )
}
