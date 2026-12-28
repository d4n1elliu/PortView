import type { ComponentPropsWithRef } from 'react'

import { BUTTON_BASE, SECONDARY_BUTTON } from '../../lib/styles'

const VARIANTS = {
  primary:
    'bg-slate-900 text-white hover:bg-slate-700 active:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-600',
  secondary: SECONDARY_BUTTON,
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: keyof typeof VARIANTS
  iconOnly?: boolean
}

function Button({
  variant = 'primary',
  type = 'button',
  iconOnly,
  className = '',
  ...rest
}: ButtonProps) {
  const size = iconOnly ? 'size-11 shrink-0 sm:size-10' : 'min-h-10 px-4 py-2 max-sm:min-h-11'
  return (
    <button
      type={type}
      className={`${BUTTON_BASE} ${size} ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  )
}

export default Button
