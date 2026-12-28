// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type { Statement } from '../api/statement'
import type { User } from '../api/types'
import { AuthContext } from '../lib/auth'
import { saveFile } from '../lib/download'
import StatementPage from './StatementPage'

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

const report: Statement = {
  date_from: '2026-01-01',
  date_to: '2026-01-15',
  market_date: '2026-01-15',
  currency: 'AUD',
  currencies: ['AUD', 'USD'],
  version: 'abc',
  opening: { as_of: '2025-12-31', cash: '100.00', holdings: '20.00', total: '120.00' },
  closing: { as_of: '2026-01-15', cash: '110.00', holdings: '24.00', total: '134.00' },
  deposits: '10.00',
  withdrawals: '2.00',
  purchases: '0.00',
  sales: '0.00',
  income: '2.00',
  pnl: '6.00',
  first_shortfall_on: null,
  has_history: true,
  positions: [
    {
      ticker: 'BHP',
      name: 'BHP Group',
      sector: 'Materials',
      opening: {
        quantity: '2',
        price: '10',
        price_date: '2025-12-31',
        price_status: 'current',
        value: '20.00',
      },
      closing: {
        quantity: '2',
        price: '12',
        price_date: '2026-01-15',
        price_status: 'current',
        value: '24.00',
      },
      trade_cash: '0.00',
      income: '2.00',
      pnl: '6.00',
      oversold: false,
    },
  ],
}

function renderPage(data = report, analyst = false) {
  const user: User = {
    name: 'Test',
    email: 'test@example.com',
    ai_enabled: false,
    role: analyst ? 'analyst' : 'operations',
    permissions: analyst ? [] : ['export_statements'],
  }
  const fetch = vi.fn<typeof window.fetch>().mockImplementation(async () => Response.json(data))
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <StatementPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

const csv = 'Export positions CSV'
const differences = 'Export differences CSV'
const printLabel = 'Print / Save PDF'

it('searches by company or ticker and keeps the original statement for print and export', async () => {
  const fetch = renderPage()
  const search = await screen.findByRole('searchbox', { name: 'Find a position' })
  const position = screen.getByText('BHP Group').closest('tr')!
  fireEvent.change(search, { target: { value: 'missing' } })
  expect(screen.getByText('No positions match your search.')).toBeTruthy()
  expect(screen.getByText(/0 of 1 · Print and CSV include all positions/)).toBeTruthy()
  expect(position.classList.contains('hidden')).toBe(true)
  expect(position.classList.contains('print:table-row')).toBe(true)
  expect(screen.getByText(csv)).toBeTruthy()
  for (const value of ['group', ' bhp ']) {
    fireEvent.change(search, { target: { value } })
    expect(position.classList.contains('hidden')).toBe(false)
  }
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('lets analysts print the breakdown without CSV permission', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  renderPage(report, true)
  await screen.findByRole('article', { name: 'Portfolio statement' })
  expect(screen.getByText('+$8.00')).toBeTruthy()
  expect(screen.getAllByText('+$6.00')).toHaveLength(2)
  expect(screen.getByText('2 units × $12.00')).toBeTruthy()
  expect(screen.queryByText(csv)).toBeNull()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'BHP' } })
  expect(screen.getByText(/1 of 1 · Print includes all positions/)).toBeTruthy()
  fireEvent.click(screen.getByText(printLabel))
  expect(print).toHaveBeenCalledOnce()
})

it('hides the previous report while editing and applies last month across the year boundary', async () => {
  const fetch = renderPage()
  await screen.findByText(csv)
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-16' } })
  expect(screen.getByText('Apply filters').hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('article')).toBeNull()
  expect(screen.queryByText(printLabel)).toBeNull()
  expect(screen.queryByText(csv)).toBeNull()
  fireEvent.click(screen.getByText('Last month'))
  fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } })
  fetch.mockResolvedValueOnce(
    Response.json({
      ...report,
      date_from: '2025-12-01',
      date_to: '2025-12-31',
      currency: 'USD',
      has_history: false,
      positions: [],
    }),
  )
  fireEvent.click(screen.getByText('Apply filters'))
  await screen.findByText(/No USD activity/)
  expect(fetch.mock.calls[1][0]).toMatch(
    /statement\?date_from=2025-12-01&date_to=2025-12-31&currency=USD$/,
  )
  expect(screen.queryByText(printLabel)).toBeNull()
})

it('shows missing data and funding warnings without treating unknown amounts as zero', async () => {
  const position = report.positions[0]
  renderPage({
    ...report,
    pnl: null,
    first_shortfall_on: '2026-01-03',
    closing: { ...report.closing, cash: null, holdings: null, total: null },
    positions: [
      {
        ...position,
        pnl: null,
        opening: { ...position.opening, price_date: '2025-12-10', price_status: 'stale' },
        closing: {
          quantity: '2',
          price_date: null,
          price: null,
          price_status: 'missing',
          value: null,
        },
      },
    ],
  })
  await screen.findByText('Missing closing prices for BHP.')
  expect(screen.getByText('Stale opening prices for BHP.')).toBeTruthy()
  expect(screen.getByText(/Cash fell below zero on 03 Jan 2026/)).toBeTruthy()
  for (const label of ['Closing value', 'Period P&L']) {
    expect(screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent).toBe('—')
  }
})

it('prints a cash-only period without offering an empty CSV', async () => {
  renderPage({ ...report, positions: [] })
  await screen.findByText('No positions or investment activity for this period.')
  expect(screen.queryByText(csv)).toBeNull()
  expect(screen.getByText(printLabel)).toBeTruthy()
})

it('requires a fresh preview after an export conflict and saves the new version', async () => {
  const fetch = renderPage()
  await screen.findByText(csv)
  fetch.mockResolvedValueOnce(
    Response.json({ detail: 'Refresh the statement before exporting.' }, { status: 409 }),
  )
  fireEvent.click(screen.getByText(csv))
  await screen.findByText('Refresh the statement before exporting.')
  expect(saveFile).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(Response.json({ ...report, version: 'def' }))
  fireEvent.click(screen.getByText('Refresh statement'))
  await screen.findByText(csv)
  fetch.mockResolvedValueOnce(new Response('ticker\r\nBHP'))
  fireEvent.click(screen.getByText(csv))
  await waitFor(() =>
    expect(saveFile).toHaveBeenCalledWith(
      expect.anything(),
      'portview-positions-AUD-2026-01-01-2026-01-15.csv',
    ),
  )
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(
    /positions\.csv\?date_from=2026-01-01&date_to=2026-01-15&currency=AUD&version=def$/,
  )
})

async function openComparison() {
  fireEvent.click(await screen.findByText('Compare with broker'))
  return within(await screen.findByRole('region', { name: 'Broker reconciliation' }))
}

function chooseCsv(text: string) {
  const file = new File([text], 'broker.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('Broker positions CSV'), { target: { files: [file] } })
}

it('compares positions and cash locally for an analyst without granting exports', async () => {
  const fetch = renderPage(report, true)
  const panel = await openComparison()
  expect(panel.getByText('Compare balances').hasAttribute('disabled')).toBe(true)
  chooseCsv('ticker,quantity,currency,as_of\nBHP.AX,2,AUD,2026-01-15\nCBA,1,AUD,2026-01-15')
  const cash = panel.getByLabelText('Broker cash (AUD)')
  fireEvent.change(cash, { target: { value: '109.79' } })
  fireEvent.click(panel.getByText('Compare balances'))
  await panel.findByText('1 matched')
  expect(panel.getByText('2 differences')).toBeTruthy()
  expect(panel.getByText('Broker only')).toBeTruthy()
  expect(panel.getByText('Review trades').getAttribute('href')).toBe('/trades')
  expect(panel.getByText('Review cash').getAttribute('href')).toBe('/cash')
  expect(panel.getByRole('table').textContent).toContain('-0.21')
  expect(panel.queryByText(differences)).toBeNull()
  fireEvent.change(panel.getByLabelText('Comparison status'), { target: { value: 'review' } })
  expect(panel.queryByText('BHP')).toBeNull()
  expect(panel.getByText('CBA')).toBeTruthy()
  fireEvent.change(cash, { target: { value: '110' } })
  expect(panel.queryByRole('table')).toBeNull()
  fireEvent.click(panel.getByText('Clear'))
  expect(panel.getByText('Compare balances').hasAttribute('disabled')).toBe(true)
  expect(fetch).toHaveBeenCalledOnce()
  expect(saveFile).not.toHaveBeenCalled()
  expect(screen.queryByText(csv)).toBeNull()
})

it('combines comparison filters without changing statement search or exporting hidden rows', async () => {
  const fetch = renderPage()
  const panel = await openComparison()
  chooseCsv('ticker,quantity\nBHP,2.000001\nCBA,12.5')
  fireEvent.change(panel.getByLabelText('Broker cash (AUD)'), { target: { value: '109.90' } })
  fireEvent.click(panel.getByText('Compare balances'))
  const search = await panel.findByRole('searchbox', { name: 'Search balances' })
  const status = panel.getByLabelText('Comparison status')
  const type = panel.getByLabelText('Balance type')
  fireEvent.change(type, { target: { value: 'positions' } })
  expect(panel.queryByText('Review cash')).toBeNull()
  fireEvent.change(status, { target: { value: 'Different' } })
  fireEvent.change(search, { target: { value: ' group ' } })
  expect(panel.getByText('BHP Group')).toBeTruthy()
  expect(panel.queryByText('CBA')).toBeNull()
  expect(panel.getByText('+0.000001')).toBeTruthy()
  expect((screen.getByLabelText('Find a position') as HTMLInputElement).value).toBe('')
  fireEvent.click(panel.getByText(differences))
  await waitFor(() => expect(saveFile).toHaveBeenCalledOnce())
  const [file, name] = vi.mocked(saveFile).mock.calls[0]
  expect(name).toBe('portview-broker-differences-AUD-2026-01-15.csv')
  expect((await file.text()).trim().split('\r\n').slice(1)).toEqual([
    '2026-01-15,AUD,units,BHP,BHP Group,2,2.000001,0.000001,Different',
  ])
  fireEvent.change(status, { target: { value: 'Broker only' } })
  expect(panel.getByText('No balances match these filters.')).toBeTruthy()
  expect(panel.queryByRole('table')).toBeNull()
  expect(panel.getByText(differences).hasAttribute('disabled')).toBe(true)
  fireEvent.click(panel.getByText('Clear filters'))
  expect(document.activeElement).toBe(search)
  expect(panel.getByText('CBA')).toBeTruthy()
  expect(panel.getByText('Cash (AUD)')).toBeTruthy()
  fireEvent.change(type, { target: { value: 'cash' } })
  expect(panel.queryByText('Review trades')).toBeNull()
  expect(panel.getByText('-0.10')).toBeTruthy()
  expect(fetch).toHaveBeenCalledOnce()
})

it('exports all filtered pages, skips matches and starts a replacement comparison afresh', async () => {
  const fetch = renderPage()
  const panel = await openComparison()
  const other = Array.from({ length: 26 }, (_, i) => 'XYZ' + String(i).padStart(2, '0') + ',1')
  chooseCsv(['ticker,quantity', 'BHP,2', 'CBA,1', ...other].join('\n'))
  fireEvent.click(panel.getByText('Compare balances'))
  await panel.findByText('1–25 of 28')
  fireEvent.click(panel.getByText('Next'))
  expect(document.activeElement).toBe(panel.getByText('26–28 of 28').closest('[role="status"]'))
  const search = panel.getByLabelText('Search balances')
  fireEvent.change(search, { target: { value: 'xyz' } })
  expect(panel.getByText('1–25 of 26')).toBeTruthy()
  fireEvent.click(panel.getByText('Next'))
  expect(panel.getByText('XYZ25')).toBeTruthy()
  fireEvent.click(panel.getByText(differences))
  await waitFor(() => expect(saveFile).toHaveBeenCalledOnce())
  const data = await vi.mocked(saveFile).mock.calls[0][0].text()
  expect(data.trim().split('\r\n')).toHaveLength(27)
  expect(data).toContain('XYZ00')
  expect(data).toContain('XYZ25')
  expect(data).not.toContain('CBA')
  fireEvent.change(search, { target: { value: '' } })
  fireEvent.change(panel.getByLabelText('Comparison status'), { target: { value: 'Match' } })
  expect(panel.getByText(differences).hasAttribute('disabled')).toBe(true)
  fireEvent.click(panel.getByText('Clear filters'))
  fireEvent.click(panel.getByText(differences))
  await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2))
  const all = await vi.mocked(saveFile).mock.calls[1][0].text()
  expect(all).not.toContain('BHP')
  expect(all).toContain('CBA')
  fireEvent.change(search, { target: { value: 'CBA' } })
  chooseCsv('ticker,quantity\nBHP,2\nRIO,1')
  expect(panel.queryByText(differences)).toBeNull()
  fireEvent.click(panel.getByText('Compare balances'))
  expect(await panel.findByText('RIO')).toBeTruthy()
  expect(panel.queryByText('Clear filters')).toBeNull()
  expect(fetch).toHaveBeenCalledOnce()
})

it('clears the comparison when the statement period or currency changes', async () => {
  renderPage()
  const panel = await openComparison()
  fireEvent.change(panel.getByLabelText('Broker cash (AUD)'), { target: { value: '110' } })
  fireEvent.click(panel.getByText('Compare balances'))
  await panel.findByText(/Only cash was compared/)
  expect(panel.queryByText(differences)).toBeNull()
  fireEvent.click(screen.getByText('Last month'))
  expect(screen.queryByText('Broker reconciliation')).toBeNull()
  expect(screen.getByText('Compare with broker').hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByText('Month to date'))
  expect((screen.getByLabelText('Broker cash (AUD)') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } })
  expect(screen.queryByLabelText('Broker positions CSV')).toBeNull()
})

it('reports file errors without retaining earlier results or comparing a partial file', async () => {
  const fetch = renderPage()
  const panel = await openComparison()
  chooseCsv('ticker,quantity\nBHP,3.01')
  fireEvent.click(panel.getByText('Compare balances'))
  await panel.findByText('1 difference')
  expect(panel.getByText(/Cash was not compared/)).toBeTruthy()
  chooseCsv('ticker,quantity\nBHP,3\nBHP,3')
  expect(panel.queryByRole('table')).toBeNull()
  expect(panel.queryByText(differences)).toBeNull()
  fireEvent.click(panel.getByText('Compare balances'))
  expect((await panel.findByRole('alert')).textContent).toContain('Row 3 · Duplicate ticker')
  chooseCsv('a'.repeat(1024 * 1024 + 1))
  fireEvent.click(panel.getByText('Compare balances'))
  expect((await panel.findByRole('alert')).textContent).toContain('up to 1 MB')
  expect(fetch).toHaveBeenCalledOnce()
})

it('keeps unreliable cash unverified even when the broker balance is zero', async () => {
  renderPage({
    ...report,
    closing: { ...report.closing, cash: null, total: null },
    first_shortfall_on: '2026-01-02',
  })
  const panel = await openComparison()
  fireEvent.change(panel.getByLabelText('Broker cash (AUD)'), { target: { value: '0' } })
  fireEvent.click(panel.getByText('Compare balances'))
  await panel.findByText('1 unverified')
  expect(panel.getByText('Check ledger')).toBeTruthy()
  expect(panel.queryByText('Match')).toBeNull()
  fireEvent.click(panel.getByText(differences))
  await waitFor(() => expect(saveFile).toHaveBeenCalledOnce())
  expect(await vi.mocked(saveFile).mock.calls[0][0].text()).toContain(
    '2026-01-15,AUD,cash,,,,0.00,,Check ledger',
  )
  fireEvent.click(screen.getByText('Close comparison'))
  expect(screen.queryByText('Broker reconciliation')).toBeNull()
})

it('paginates broker-only positions and downloads a blank template', async () => {
  renderPage({ ...report, positions: [], has_history: false })
  const panel = await openComparison()
  fireEvent.click(panel.getByText('Download CSV template'))
  expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), 'portview-broker-template.csv')
  expect(await vi.mocked(saveFile).mock.calls[0][0].text()).toBe(
    'ticker,quantity,currency,as_of\r\n',
  )
  const rows = Array.from({ length: 26 }, (_, i) => 'X' + String(i).padStart(2, '0') + ',1')
  chooseCsv('ticker,quantity\n' + rows.join('\n'))
  fireEvent.click(panel.getByText('Compare balances'))
  await panel.findByText('1–25 of 26')
  expect(panel.queryByText('X25')).toBeNull()
  fireEvent.click(panel.getByText('Next'))
  expect(panel.getByText('X25')).toBeTruthy()
})
