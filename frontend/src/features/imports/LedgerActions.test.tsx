// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LedgerActions from './LedgerActions'

afterEach(cleanup)

it('keeps focus on the record action without reopening a dialog during refresh', () => {
  const onChange = vi.fn()
  const actions = (disabled: boolean) => (
    <LedgerActions
      editable
      canExport
      disabled={disabled}
      recordLabel="Record transfer"
      onChange={onChange}
    />
  )
  const { rerender } = render(actions(false))
  const record = screen.getByRole('button', { name: 'Record transfer' })
  fireEvent.click(record)
  expect(onChange).toHaveBeenCalledWith('record')
  expect(document.activeElement).toBe(record)
  rerender(actions(true))
  expect(record.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(record)
  expect(onChange).toHaveBeenCalledTimes(1)
  rerender(actions(false))
  expect(document.activeElement).toBe(record)
  fireEvent.click(record)
  expect(onChange).toHaveBeenCalledTimes(2)
})
