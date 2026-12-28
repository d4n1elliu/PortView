import { Link } from 'react-router'

import { ACTION_BUTTON, MUTED_TEXT } from '../../lib/styles'

interface NotFoundNoteProps {
  message: string
  backTo: string
  backLabel: string
}

function NotFoundNote({ message, backTo, backLabel }: NotFoundNoteProps) {
  return (
    <p className={MUTED_TEXT + ' flex flex-wrap items-center gap-2'}>
      {message}{' '}
      <Link to={backTo} className={ACTION_BUTTON}>
        {backLabel}
      </Link>
    </p>
  )
}

export default NotFoundNote
