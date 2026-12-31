import { Link } from 'react-router'

import { APP_NAME } from '../config'
import { ROUTES } from '../routes'

export default function PublicHomeLink({ className }: { className: string }) {
  return (
    <Link
      to={ROUTES.landing}
      aria-label={APP_NAME + ' home'}
      className={
        'inline-flex min-h-11 w-fit max-w-full items-center gap-2 rounded-md tracking-tight ' +
        className
      }
    >
      <img src="/favicon.svg" width="36" height="36" className="size-[1.5em] shrink-0" alt="" />
      {APP_NAME}
    </Link>
  )
}
