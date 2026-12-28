import type { ComponentPropsWithRef } from 'react'

import { COLOUR_TRANSITION } from '../../lib/styles'

const BASE = `min-h-10 max-w-full rounded-lg px-4 py-2 text-sm font-medium max-sm:min-h-11 disabled:cursor-not-allowed ${COLOUR_TRANSITION}`

const VARIANTS = {
  primary:
    'bg-slate-900 text-white hover:bg-slate-700 active:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-600',
  secondary:
    'border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 disabled:text-slate-500 disabled:hover:bg-white',
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: keyof typeof VARIANTS
}

function Button({ variant = 'primary', type = 'button', className = '', ...rest }: ButtonProps) {
  return <button type={type} className={`${BASE} ${VARIANTS[variant]} ${className}`} {...rest} />
}

export default Button
