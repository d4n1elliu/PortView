import { Link } from 'react-router'

import type { User } from '../api/types'
import Button from '../components/ui/Button'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS } from '../lib/roles'
import { ROUTES } from '../routes'

function AccountStatus({ user }: { user: User }) {
  const { signOut } = useAuth()

  return (
    <div className="flex items-center justify-between gap-3 @max-7xl/header:mt-2 @max-7xl/header:border-t @max-7xl/header:border-slate-200 @max-7xl/header:px-2 @max-7xl/header:pt-3">
      <Link
        to={ROUTES.account}
        className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-sm leading-tight font-medium hover:bg-slate-100 @max-7xl/header:min-h-11 @7xl/header:max-w-40 @7xl/header:text-right"
      >
        <span className="min-w-0 wrap-anywhere @7xl/header:truncate" title={user.name}>
          <span className="sr-only">Account for</span> {user.name}{' '}
          <span className="block text-xs font-normal text-slate-500">{ROLE_LABELS[user.role]}</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 shrink-0 text-slate-500 @7xl/header:hidden"
        >
          <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </Link>
      <Button variant="secondary" className="shrink-0 @max-7xl/header:min-h-11" onClick={signOut}>
        Sign out
      </Button>
    </div>
  )
}

export default AccountStatus
