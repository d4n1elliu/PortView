import { Link } from 'react-router'

import type { User } from '../api/types'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS } from '../lib/roles'
import { NAME_LINK } from '../lib/styles'
import { ROUTES } from '../routes'
import Button from './Button'

function AccountStatus({ user }: { user: User }) {
  const { signOut } = useAuth()

  return (
    <div className="flex items-center justify-between gap-3 max-lg:mt-2 max-lg:border-t max-lg:border-slate-200 max-lg:px-2 max-lg:pt-3">
      <Link
        to={ROUTES.account}
        aria-label={`Account for ${user.name}`}
        className={`${NAME_LINK} flex min-w-0 items-center gap-2 text-sm leading-tight max-lg:min-h-11 lg:max-w-40 lg:text-right`}
      >
        <span className="wrap-anywhere">
          {user.name}
          <span className="block text-xs font-normal text-slate-500">{ROLE_LABELS[user.role]}</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 shrink-0 text-slate-500 lg:hidden"
        >
          <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </Link>
      <Button variant="secondary" className="shrink-0 max-lg:min-h-11" onClick={signOut}>
        Sign out
      </Button>
    </div>
  )
}

export default AccountStatus
