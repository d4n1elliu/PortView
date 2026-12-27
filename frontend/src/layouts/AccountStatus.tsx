import { Link } from 'react-router'

import type { User } from '../api/types'
import Button from '../components/ui/Button'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS } from '../lib/roles'
import { NAME_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

function AccountStatus({ user }: { user: User }) {
  const { signOut } = useAuth()

  return (
    <div className="flex items-center justify-between gap-3 max-xl:mt-2 max-xl:border-t max-xl:border-slate-200 max-xl:px-2 max-xl:pt-3">
      <Link
        to={ROUTES.account}
        className={`${NAME_LINK} flex min-w-0 items-center gap-2 text-sm leading-tight max-xl:min-h-11 xl:max-w-40 xl:text-right`}
      >
        <span className="min-w-0 wrap-anywhere xl:truncate" title={user.name}>
          <span className="sr-only">Account for</span> {user.name}{' '}
          <span className="block text-xs font-normal text-slate-500">{ROLE_LABELS[user.role]}</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 shrink-0 text-slate-500 xl:hidden"
        >
          <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </Link>
      <Button variant="secondary" className="shrink-0 max-xl:min-h-11" onClick={signOut}>
        Sign out
      </Button>
    </div>
  )
}

export default AccountStatus
