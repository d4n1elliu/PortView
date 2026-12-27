// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { AuthContext } from '../lib/auth'
import { saveFile } from '../lib/download'
import type { components } from '../api/generated/schema'
import type { User } from '../api/types'
import type { CashEntry, CashPage as CashPageData } from '../features/cash/api'
import CashPage from './CashPage'

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const transfer = {
  id: 3,
  import_batch_id: null,
  kind: 'deposit',
  currency: 'AUD',
  amount: '100.00',
  balance: '100.00',
  recorded_by: 'Operator',
  effective_date: '2026-02-01',
  reference: 'Funding',
} satisfies CashEntry
const totals = {
  currency: 'AUD',
  balance: '80.00',
  deposits: '100.00',
  withdrawals: '0.00',
  trade_cash: '-20.00',
  income: '0.00',
  oversold: false,
  first_shortfall_on: null,
}
const page: CashPageData = {
  balances: [totals],
  as_of: '2026-02-02',
  currencies: ['AUD', 'USD'],
  limit: 25,
  offset: 0,
  total: 2,
  items: [
    {
      ...transfer,
      kind: 'buy',
      amount: '-20.00',
      balance: '80.00',
      reference: 'BHP',
      recorded_by: null,
    },
    transfer,
  ],
}

function renderCash(operations = true, result = page, path = '/cash') {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades', 'export_ledgers'] : [],
    ai_enabled: false,
  }
  const post = vi.fn(async (url: string, body: unknown) =>
    url.endsWith('/void')
      ? new Response(null, { status: 204 })
      : Response.json(body, { status: 201 }),
  )
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST')
      return post(url, init.body instanceof FormData ? init.body : JSON.parse(String(init.body)))
    return Response.json(result)
  })
  vi.stubGlobal('fetch', fetch)
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <CashPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return { post, fetch }
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

it('shows cash and its sources but hides writes from analysts', async () => {
  renderCash(false)
  expect(await screen.findByText('AUD cash balance')).toBeTruthy()
  expect(screen.getByText('BHP').getAttribute('href')).toBe('/securities/BHP')
  expect(screen.getByText('Funding')).toBeTruthy()
  expect(screen.queryByText('Import CSV')).toBeNull()
  expect(screen.queryByText('Export CSV')).toBeNull()
  expect(screen.queryByText('Record transfer')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
})

it('downloads filtered transfers without changing the cash activity filters', async () => {
  const { fetch } = renderCash(true, page, '/cash?currency=AUD')
  await screen.findByText('Cash activity')
  fireEvent.click(screen.getByLabelText('Transfers only'))
  await screen.findByText('Cash activity')
  fireEvent.click(screen.getByText('Export CSV'))
  const dialog = within(screen.getByRole('dialog', { name: 'Export cash transfers' }))
  expect(dialog.getByLabelText('Currency')).toHaveProperty('value', 'AUD')
  expect(dialog.getByLabelText('To')).toHaveProperty('value', page.as_of)
  fill('From (optional)', '2026-02-02')
  fill('To', '2026-02-01')
  expect(dialog.getByRole('alert').textContent).toMatch(/start date/)
  expect(dialog.getByText('Download CSV')).toHaveProperty('disabled', true)
  fill('From (optional)', '2026-01-01')
  fireEvent.change(dialog.getByLabelText('Currency'), { target: { value: 'USD' } })
  fetch.mockResolvedValueOnce(new Response(null, { status: 204 }))
  fireEvent.click(dialog.getByText('Download CSV'))
  expect(await dialog.findByText('No transfers match these filters.')).toBeTruthy()
  expect(saveFile).not.toHaveBeenCalled()
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(
    /\/cash\/export\?date_from=2026-01-01&date_to=2026-02-01&currency=USD$/,
  )
  fetch.mockResolvedValueOnce(new Response('deposit', { headers: { 'Content-Type': 'text/csv' } }))
  fireEvent.click(dialog.getByText('Download CSV'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), 'portview-cash-transfers.csv')
  expect(screen.getByLabelText('Currency')).toHaveProperty('value', 'AUD')
  expect(screen.getByLabelText('Transfers only')).toHaveProperty('checked', true)
})

it('retains a rejected withdrawal and refreshes the selected currency on save', async () => {
  const { post, fetch } = renderCash()
  post.mockResolvedValueOnce(Response.json({ detail: 'Insufficient cash.' }, { status: 409 }))
  await screen.findByText('Cash activity')
  fireEvent.click(screen.getByText('Record transfer'))
  fill('Transfer type', 'withdrawal')
  fill('Transfer currency', 'USD')
  fill('Amount', '123.45')
  fill('Reference (optional)', 'External')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Insufficient cash.')).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash$/), {
    kind: 'withdrawal',
    currency: 'USD',
    effective_date: '2026-02-02',
    amount: '123.45',
    reference: 'External',
  })
  fill('Amount', '10')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Transfer recorded.')).toBeTruthy()
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toContain('currency=USD'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('preserves the cents of a large deposit without a reference', async () => {
  const { post } = renderCash()
  await screen.findByText('Cash activity')
  fireEvent.click(screen.getByText('Record transfer'))
  fill('Amount', '900719925474099.91')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Transfer recorded.')).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash$/), {
    kind: 'deposit',
    currency: 'AUD',
    effective_date: '2026-02-02',
    amount: '900719925474099.91',
    reference: '',
  })
})

it('offers a reasoned void only for manual transfers', async () => {
  const { post } = renderCash()
  fireEvent.click(await screen.findByRole('button', { name: 'Void deposit 3' }))
  expect(screen.getAllByText('Void')).toHaveLength(1)
  fill('Reason for change', '  ')
  fireEvent.click(screen.getByText('Confirm void'))
  expect(post).not.toHaveBeenCalled()
  fill('Reason for change', 'Wrong date')
  fireEvent.click(screen.getByText('Confirm void'))
  expect(await screen.findByText(/Transfer voided/)).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash\/3\/void$/), {
    reason: 'Wrong date',
  })
})

it('resets pagination and keeps historical views read-only', async () => {
  const { fetch } = renderCash(true, { ...page, total: 27 })
  fireEvent.click(await screen.findByText('Next'))
  await screen.findByText('Cash activity')
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('offset=25')
  fireEvent.click(screen.getByLabelText('Transfers only'))
  await screen.findByText(/Balances include all activity/)
  fill('As of', '2026-02-01')
  await screen.findByText('Cash activity')
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('offset=0&as_of=2026-02-01&transfers_only=true')
  expect(screen.queryByText('Import CSV')).toBeNull()
  expect(screen.queryByText('Import history')).toBeNull()
  expect(screen.queryByText('Record transfer')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Record transfer')).toBeTruthy()
})

it('supports the first deposit before any trade', async () => {
  renderCash(true, { ...page, total: 0, balances: [], items: [] })
  expect(await screen.findByText(/No cash activity yet/)).toBeTruthy()
  fireEvent.click(screen.getByText('Record transfer'))
  fill('Amount', '100')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Transfer recorded.')).toBeTruthy()
})

it('keeps an unknown currency visible and allows clearing it before recording transfers', async () => {
  renderCash(true, { ...page, items: [], total: 0 }, '/cash?currency=ZZZ')
  await screen.findByText('ZZZ (unavailable)')
  expect(screen.queryByText('Record transfer')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Record transfer')).toBeTruthy()
})

it('opens a cash alert in its currency and clears the filter', async () => {
  const { fetch } = renderCash(false, page, '/cash?currency=AUD')
  await screen.findByText('AUD cash balance')
  expect(fetch.mock.calls[0][0]).toContain('currency=AUD')
  fireEvent.click(screen.getByText('Clear filters'))
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).not.toContain('currency='))
  expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveProperty('value', '')
})

const preview: components['schemas']['TransferPreview'] = {
  review: 'reviewed-statement',
  rows: [
    { row_number: 2, transfer, saved_id: transfer.id, repeats_row: null },
    {
      row_number: 3,
      transfer: { ...transfer, reference: 'New deposit' },
      saved_id: null,
      repeats_row: null,
    },
  ],
  errors: [],
  balances: [
    { currency: 'AUD', before: '80.00', deposits: '100.00', withdrawals: '0.00', after: '180.00' },
  ],
}

function selectStatement(contents = 'cash') {
  const file = new File([contents], 'statement.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('Cash CSV file'), { target: { files: [file] } })
  fireEvent.click(screen.getByText('Preview transfers'))
  return file
}

it('confirms only the reviewed file and retries a failed data check without importing twice', async () => {
  const { fetch, post } = renderCash(true, page, '/cash?currency=USD')
  await screen.findByText('Cash activity')
  post
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({ imported: 1 }))
  fireEvent.click(screen.getByText('Import CSV'))
  const file = selectStatement()
  const confirm = await screen.findByText('Confirm import (1)')
  expect(screen.getByText('$180.00')).toBeTruthy()
  expect(screen.getByText('Saved #3')).toBeTruthy()
  expect(post).toHaveBeenCalledTimes(1)
  expect(post.mock.calls[0][0]).toMatch(/\/cash\/import\/preview$/)
  expect((post.mock.calls[0][1] as FormData).get('review')).toBeNull()
  const previous = fetch.getMockImplementation()!
  const quality = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ detail: 'Unavailable' }, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ issues: [{ kind: 'missing_deposit' }, { kind: 'stale_price' }] }),
    )
  fetch.mockImplementation((url, init) =>
    url.endsWith('/portfolio/data-quality') ? quality() : previous(url, init),
  )
  fireEvent.click(confirm)
  expect(
    await screen.findByText('Imported 1 transfer from statement.csv. Skipped 1 duplicate.'),
  ).toBeTruthy()
  expect(post.mock.calls[1][0]).toMatch(/\/cash\/import$/)
  const body = post.mock.calls[1][1] as FormData
  expect(body.get('file')).toBe(file)
  expect(body.get('review')).toBe(preview.review)
  await waitFor(() => expect(screen.getByLabelText('Currency')).toHaveProperty('value', ''))
  await waitFor(() => {
    const requests = fetch.mock.calls.filter(([url]) => url.includes('/cash?'))
    expect(requests.at(-1)?.[0]).not.toContain('currency=')
  })
  fireEvent.click(await screen.findByText('Retry check'))
  expect(await screen.findByText('1 cash issue to review.')).toBeTruthy()
  expect(screen.getByText('View data quality').getAttribute('href')).toBe('/portfolio/data-quality')
  expect(quality).toHaveBeenCalledTimes(2)
  expect(post).toHaveBeenCalledTimes(2)
})

it('rechecks cash when two different statements have the same filename and counts', async () => {
  const { fetch, post } = renderCash()
  const quality = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ issues: [{ kind: 'cash_shortfall' }] }))
    .mockResolvedValueOnce(Response.json({ issues: [] }))
  const previous = fetch.getMockImplementation()!
  fetch.mockImplementation((url, init) =>
    url.endsWith('/portfolio/data-quality') ? quality() : previous(url, init),
  )
  for (const reference of ['First', 'Second']) {
    await screen.findByText('Cash activity')
    const row = { ...preview.rows[1], transfer: { ...transfer, reference } }
    post
      .mockResolvedValueOnce(Response.json({ ...preview, rows: [row], review: reference }))
      .mockResolvedValueOnce(Response.json({ imported: 1 }))
    fireEvent.click(screen.getByText('Import CSV'))
    selectStatement(reference)
    fireEvent.click(await screen.findByText('Confirm import (1)'))
    await screen.findByText(
      reference === 'First' ? '1 cash issue to review.' : 'No cash issues found.',
    )
  }
  expect(quality).toHaveBeenCalledTimes(2)
})

it('returns to the first page when filtering for duplicates and keeps the import count', async () => {
  const { post } = renderCash()
  await screen.findByText('Cash activity')
  const rows = Array.from({ length: 9 }, (_, index) => ({
    ...preview.rows[1],
    row_number: index + 2,
    transfer: { ...transfer, reference: 'Transfer ' + index },
    saved_id: index === 0 ? transfer.id : null,
  }))
  post.mockResolvedValueOnce(Response.json({ ...preview, rows }))
  fireEvent.click(screen.getByText('Import CSV'))
  selectStatement()
  fireEvent.click(await screen.findByText('Next'))
  expect(screen.getByText('Row 10')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('list', { name: 'Transfers in file' }))
  fireEvent.click(screen.getByLabelText('Show duplicates only'))
  expect(screen.getByText('Saved #3')).toBeTruthy()
  expect(screen.queryByText('Row 10')).toBeNull()
  expect(screen.getByText('Confirm import (8)')).toBeTruthy()
})

it('shows the source row for file errors and blocks unfunded or duplicate-only imports', async () => {
  const { post } = renderCash()
  await screen.findByText('Cash activity')
  const errors = [{ row: 3, column: 'amount', message: 'Check this amount.' }]
  post
    .mockResolvedValueOnce(Response.json({ detail: 'Nothing saved.', errors }, { status: 422 }))
    .mockResolvedValueOnce(Response.json({ ...preview, errors }))
    .mockResolvedValueOnce(
      Response.json({ ...preview, balances: [], rows: preview.rows.slice(0, 1) }),
    )
  fireEvent.click(screen.getByText('Import CSV'))
  selectStatement()
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Row 3, amount · Check this amount.',
  )
  expect(screen.queryByText(/Confirm import/)).toBeNull()
  selectStatement()
  expect(await screen.findByText('Confirm import (1)')).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByText('Change file'))
  selectStatement()
  expect(await screen.findByText(/Every transfer matches/)).toBeTruthy()
  expect(screen.queryByText(/Confirm import/)).toBeNull()
  expect(post.mock.calls.every(([url]) => url.endsWith('/preview'))).toBe(true)
})

it('discards a stale review and requires the replacement file to be previewed', async () => {
  const { post } = renderCash()
  await screen.findByText('Cash activity')
  post
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({ detail: 'Review the file again.' }, { status: 409 }))
  fireEvent.click(screen.getByText('Import CSV'))
  selectStatement()
  fireEvent.click(await screen.findByText('Confirm import (1)'))
  expect(await screen.findByText('Review the file again.')).toBeTruthy()
  expect(screen.getByText('Preview transfers')).toHaveProperty('disabled', true)
  expect(screen.queryByText('Confirm import (1)')).toBeNull()
  expect(screen.queryByText(/Imported 1/)).toBeNull()
})

async function openBatch(operations: boolean) {
  const { fetch, post } = renderCash(operations)
  await screen.findByText('Cash activity')
  const batch = {
    id: 12,
    file_name: 'receipts.csv',
    row_count: 2,
    imported_by: 'Operator',
    created_at: '2026-02-02T10:00:00Z',
    rolled_back_at: null,
    revision: 3,
  }
  fetch
    .mockResolvedValueOnce(Response.json({ items: [batch], total: 1, offset: 0, limit: 10 }))
    .mockResolvedValueOnce(
      Response.json([
        { ...transfer, import_row: 2, voided_at: null },
        { ...transfer, import_row: 4, voided_at: '2026-02-03T10:00:00Z' },
      ]),
    )
  fireEvent.click(screen.getByText('Import history'))
  fireEvent.click(await screen.findByText('#12 · receipts.csv'))
  await screen.findByText('Voided')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/cash\/imports\/12\/transfers$/)
  return post
}

it('lets an analyst inspect imported transfers without a rollback action', async () => {
  await openBatch(false)
  expect(screen.getByText('Row 4')).toBeTruthy()
  expect(screen.queryByText('Confirm rollback')).toBeNull()
  expect(screen.queryByLabelText('Reason for change')).toBeNull()
})

it('keeps a rejected rollback open with the reviewed revision and reason', async () => {
  const post = await openBatch(true)
  post.mockResolvedValueOnce(
    Response.json({ detail: 'Later withdrawal needs these funds.' }, { status: 409 }),
  )
  expect(screen.getByText(/removes 1 active transfer/)).toBeTruthy()
  fill('Reason for change', 'Wrong file')
  fireEvent.click(screen.getByText('Confirm rollback'))
  await screen.findByText('Later withdrawal needs these funds.')
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash\/imports\/12\/rollback$/), {
    revision: 3,
    reason: 'Wrong file',
  })
  expect(screen.getByLabelText('Reason for change')).toHaveProperty('value', 'Wrong file')
  expect(screen.queryByText(/Rolled back cash import/)).toBeNull()
})
