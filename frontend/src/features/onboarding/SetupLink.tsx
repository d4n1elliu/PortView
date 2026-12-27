import { Link, useLocation } from 'react-router'

import { TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'

function SetupLink() {
  const { state } = useLocation()
  if (state?.fromSetup === true) return null
  return (
    <Link to={ROUTES.gettingStarted} className={TEXT_LINK}>
      Review portfolio setup
    </Link>
  )
}

export default SetupLink
