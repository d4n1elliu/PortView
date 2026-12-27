import { useState } from 'react'

import { COLOUR_TRANSITION, FOCUS_OUTLINE } from '../../lib/styles'
import EyeIcon from './EyeIcon'
import TextField from './TextField'
import type { TextFieldProps } from './TextField'

const EYE_BUTTON =
  `mr-1.5 rounded-md p-1.5 text-slate-400 hover:text-slate-700 ` +
  `${COLOUR_TRANSITION} ${FOCUS_OUTLINE}`

function PasswordField(props: Omit<TextFieldProps, 'type' | 'trailing' | 'autoFocus'>) {
  const [visible, setVisible] = useState(false)

  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
          className={EYE_BUTTON}
        >
          <EyeIcon crossedOut={visible} />
        </button>
      }
    />
  )
}

export default PasswordField
