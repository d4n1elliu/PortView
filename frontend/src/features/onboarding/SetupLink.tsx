import { Link, useLocation } from 'react-router'

import { ACTION_BUTTON } from '../../lib/styles'
import { ROUTES } from '../../routes'

function SetupLink() {
  const { state } = useLocation()
  if (state?.fromSetup === true) return null
  return (
    <Link to={ROUTES.gettingStarted} className={ACTION_BUTTON}>
      Review portfolio setup
    </Link>
  )
}

export default SetupLink
