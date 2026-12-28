import { useId } from 'react'
import type { ReactNode, Ref } from 'react'

import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'

export interface TextFieldProps {
  label: string
  type: 'email' | 'password' | 'text'
  value: string
  autoComplete: string
  onChange: (value: string) => void
  labelAction?: ReactNode
  maxLength?: number
  trailing?: ReactNode
  autoFocus?: boolean
  inputRef?: Ref<HTMLInputElement>
}

function TextField(props: TextFieldProps) {
  const { label, type, value, autoComplete, onChange, trailing, autoFocus, inputRef } = props
  const id = useId()

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative order-last w-full">
        <input
          id={id}
          ref={inputRef}
          type={type}
          value={value}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          maxLength={props.maxLength}
          required
          onChange={(event) => onChange(event.target.value)}
          className={`${TEXT_INPUT} ${FOCUS_OUTLINE} ${trailing ? 'pr-12 sm:pr-10' : ''}`}
        />
        {trailing && <div className="absolute inset-y-0 right-0 flex items-center">{trailing}</div>}
      </div>
      {props.labelAction}
    </div>
  )
}

export default TextField
