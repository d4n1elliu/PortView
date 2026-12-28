import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ portfolio: 'history', trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('a manager can sort, page, filter and export 501 trades without changing the chart', async ({
  page,
  signIn,
}) => {
  await page.goto('/securities/bhp')
  await signIn('pm')
  await expect(page).toHaveURL('/securities/BHP')
  await expect(page).toHaveTitle('BHP | PortView')
  await expect(page.getByRole('heading', { name: 'BHP', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Record trade' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Record split' })).toHaveCount(0)
  await expect(page.getByText('Stale price', { exact: true })).toBeVisible()
  await expect(page.getByText(/1 trade predates the first close/)).toBeVisible()
  const chart = page.getByRole('table', { name: /Closing price of BHP/ })
  await page.getByText(/View chart data/).press('Enter')
  const buy = chart.getByRole('row').filter({ hasText: '31 Jan 2025' })
  const label = 'Bought 1,000 at $40.00 on 31 Jan 2025'
  await expect(buy).toContainText(label)
  await expect(chart).toContainText('across 499 trades')
  const table = page.getByRole('table', { name: 'Trade records' })
  await expect(table.getByRole('row')).toHaveCount(26)
  await table.getByRole('button', { name: 'Quantity' }).click()
  await expect(table.getByRole('row').nth(1)).toContainText('03 Jan 2025')
  await expect(buy).toContainText(label)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('26–50 of 501')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Trade history' })).toBeFocused()
  await expect(buy).toContainText(label)
  await page.getByLabel('Side', { exact: true }).selectOption('SELL')
  await expect(page.getByText('No trades match the filters.')).toBeVisible()
  await expect(buy).toContainText(label)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByText('1–25 of 501')).toBeVisible()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('BHP-trades.csv')
  const rows = parse(await readFile(await file.path()), { columns: true, bom: true })
  expect(rows).toHaveLength(501)
  expect(rows[500]).toMatchObject({
    ticker: 'BHP',
    quantity: expect.stringMatching(/^1000(\.0+)?$/),
  })
  await checkAccessibility(page)
})

test('mobile analysts can inspect each range and read the chart and trade cards without scrolling sideways', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/securities/BHP')
  await signIn('analyst')
  const ranges = page.getByRole('group', { name: 'Price history range' })
  const chart = page.getByRole('img', { name: /Closing price of BHP/ })
  await expect(chart).toBeVisible()
  for (const [label, start] of [
    ['1M', '2025-07-31'],
    ['3M', '2025-06-30'],
    ['6M', '2025-04-30'],
    ['1Y', '2025-01-31'],
    ['All', '2025-01-31'],
  ]) {
    const control = ranges.getByRole('button', { name: label, exact: true })
    await control.press('Enter')
    await expect(control).toHaveAttribute('aria-pressed', 'true')
    const dates = page.locator('section').filter({ has: ranges }).locator('time')
    await expect(dates.first()).toHaveAttribute('datetime', start)
    await expect(dates.last()).toHaveAttribute('datetime', '2025-08-29')
    await expect(chart).toHaveAccessibleName(/29 Aug 2025/)
  }
  await page.getByText(/View chart data/).press('Enter')
  const figures = page.getByRole('list', { name: /Closing price of BHP/ })
  await expect(figures).toContainText('Bought 1,000')
  await page.getByLabel('Show trades').uncheck()
  await expect(figures).not.toContainText('Bought 1,000')
  await expect(figures).toContainText('$40.00')
  const cards = page.getByRole('list', { name: 'Trade records' })
  await expect(cards.getByRole('listitem')).toHaveCount(25)
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Record split' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Filters and sort' }).click()
  await page.getByLabel('Sort by').selectOption('quantity')
  await expect(cards.getByRole('listitem').first()).toContainText('03 Jan 2025')
  await expectNoHorizontalOverflow(cards)
  await expectNoHorizontalOverflow(figures)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
})

test('operations can review a split and reverse it without changing the execution price', async ({
  page,
  signIn,
}) => {
  await page.goto('/securities/CBA')
  await signIn()
  const summary = page.getByRole('region', { name: 'Security summary' })
  await expect(summary).toContainText('No open position')
  await expect(summary).toContainText('$110.00')
  await expect(page.getByText('+$100.00')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Manage watchlist' })).toHaveAttribute(
    'href',
    '/watchlist?ticker=CBA',
  )
  await expect(page.getByRole('link', { name: 'Record trade' })).toHaveAttribute(
    'href',
    '/trades?record=CBA',
  )
  await page.goto('/securities/BHP')
  await page.getByText(/View chart data/).click()
  const chart = page.getByRole('table', { name: /Closing price of BHP/ })
  const buy = chart.getByRole('row').filter({ hasText: '31 Jan 2025' })
  await page.getByRole('button', { name: 'Record split' }).click()
  await page.getByLabel('Effective date').fill('2025-02-03')
  await page.getByLabel('New units').fill('2')
  await page.getByLabel('Old units').fill('1')
  await page.getByRole('button', { name: 'Preview split' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button', { name: 'Confirm split' }).click()
  await expect(buy.getByRole('cell').nth(1)).toHaveText('$20.00')
  await expect(buy).toContainText('Bought 1,000 at $40.00')
  await page.getByRole('button', { name: /Reverse BHP split/ }).click()
  await dialog.getByLabel('Reason for change').fill('Reverse the sample split')
  await dialog.getByRole('button', { name: 'Reverse split' }).click()
  await expect(buy.getByRole('cell').nth(1)).toHaveText('$40.00')
})

test('unheld securities distinguish a flat day from a single close', async ({ page, signIn }) => {
  await page.goto('/securities/TLS')
  await signIn('analyst')
  const summary = page.getByRole('region', { name: 'Security summary' })
  await expect(summary).toContainText('No open position')
  await expect(summary).toContainText('$3.125')
  await expect(summary).toContainText('0.00%')
  await expect(page.getByText('No trades recorded for TLS.')).toBeVisible()
  await expect(page.getByLabel('Show trades')).toHaveCount(0)
  await checkAccessibility(page)

  await page.goto('/securities/RIO')
  await expect(page.getByText('One close in this range')).toBeVisible()
  await expect(summary).toContainText('$120.00')
  await expect(summary).toContainText('Unavailable')
  await expect(summary).not.toContainText('0.00%')
  await expect(page.getByRole('group', { name: 'Price history range' })).toHaveCount(0)
  await expect(page.getByRole('img', { name: /Closing price of RIO/ })).toHaveCount(0)
  await checkAccessibility(page)
})

test('missing prices and a failed history request leave the rest of the page usable', async ({
  page,
  signIn,
}) => {
  await page.goto('/securities/CSL')
  await signIn()
  await expect(page.getByText(/No closing prices are stored for CSL/)).toBeVisible()
  await expect(page.getByText('No trades recorded for CSL.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Price history range' })).toHaveCount(0)
  await page.route('**/api/securities/BHP/history', (route) => route.fulfill({ status: 503 }), {
    times: 1,
  })
  await page.goto('/securities/BHP')
  await expect(page.getByRole('table', { name: 'Trade records' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  await page.getByRole('button', { name: 'Record split' }).click()
  await page.getByLabel('New units').fill('2')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('img', { name: /Closing price of BHP/ })).toBeVisible()
  await expect(page.getByLabel('New units')).toHaveValue('2')
  await page.goto('/securities/UNKNOWN')
  await expect(page.getByText('No security has the ticker UNKNOWN.')).toBeVisible()
})
