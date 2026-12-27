import type { User } from '../api/types'
import Button from '../components/ui/Button'
import { FOCUS_OUTLINE } from '../lib/styles'
import { pagesFor } from '../routes'
import AccountStatus from './AccountStatus'
import HeaderLink from './HeaderLink'
import { useHeaderDisclosure } from './useHeaderDisclosure'

const DROPDOWN =
  'absolute top-full right-0 z-30 max-h-[calc(100dvh-5rem)] w-full overflow-y-auto ' +
  'border-y border-slate-200 bg-white px-4 py-3 shadow-lg sm:mt-2 sm:w-80 sm:rounded-xl sm:border sm:p-2'

function NavBar({ user }: { user: User }) {
  const { open, setOpen, panelId, container, toggle } = useHeaderDisclosure()

  return (
    <div ref={container} className="shrink-0 sm:relative">
      <Button
        ref={toggle}
        variant="secondary"
        className={`flex min-h-11 items-center gap-2 xl:hidden ${FOCUS_OUTLINE}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="size-4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d={open ? 'M4 4l12 12M16 4 4 16' : 'M2 4h16M2 10h16M2 16h16'} />
        </svg>
        Menu
      </Button>
      <div id={panelId} className={open ? DROPDOWN : 'hidden items-center gap-4 xl:flex'}>
        <nav aria-label="Main" className="flex flex-col gap-1 xl:flex-row">
          {pagesFor(user).map((page) => (
            <HeaderLink key={page.path} to={page.path}>
              {page.label}
            </HeaderLink>
          ))}
        </nav>
        <AccountStatus user={user} />
      </div>
    </div>
  )
}

export default NavBar
