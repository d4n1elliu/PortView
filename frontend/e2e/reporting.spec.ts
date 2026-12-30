import { readFile } from 'node:fs/promises'
import type { Locator } from '@playwright/test'
import { parse } from 'csv-parse/sync'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

async function expectIntactAmount(amount: Locator) {
  await expect(amount).toBeVisible()
  const fits = await amount.evaluate((node) => {
    const text = node.ownerDocument.createRange()
    text.selectNodeContents(node)
    const cell = node.closest('dd, td')!.getBoundingClientRect()
    const bounds = text.getBoundingClientRect()
    return (
      text.getClientRects().length === 1 &&
      bounds.left >= cell.left - 1 &&
      bounds.right <= cell.right + 1
    )
  })
  expect(fits).toBe(true)
}

test('large balances and losses keep their signs and cents on narrow screens', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.route('**/api/portfolio/value-history?**', async (route) => {
    const history = await (await route.fetch()).json()
    history.investment_change = '-12345678.91'
    history.points.at(-1).total = '1483156.45'
    await route.fulfill({ json: history })
  })
  await page.route('**/api/portfolio/statement**', async (route) => {
    const report = await (await route.fetch()).json()
    report.closing.total = '123456789.45'
    report.positions[0].pnl = '-12345678.91'
    await route.fulfill({ json: report })
  })
  await page.goto('/dashboard')
  await signIn()
  const root = page.locator('html')
  const history = page.locator('dl').filter({ hasText: 'Investment change' })
  for (const size of ['100%', '150%']) {
    await root.evaluate((node, value) => {
      node.style.fontSize = value
    }, size)
    await expectIntactAmount(history.getByText('-$12,345,678.91', { exact: true }))
    await expectIntactAmount(history.getByText('$1,483,156.45', { exact: true }))
    await expectNoHorizontalOverflow(root)
  }
  await page.goto('/statement?date_from=2025-02-01&date_to=2025-02-28&currency=AUD')
  const balances = page.getByRole('table', { name: 'Opening and closing balances' })
  const positions = page.getByRole('table', { name: 'Statement positions' })
  for (const size of ['100%', '150%']) {
    await root.evaluate((node, value) => {
      node.style.fontSize = value
    }, size)
    await expectIntactAmount(balances.getByText('$123,456,789.45', { exact: true }))
    await expectIntactAmount(positions.getByText('-$12,345,678.91', { exact: true }))
    await expectNoHorizontalOverflow(root)
  }
})

test('a completed report opens the same statement and prints all positions after a search', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/reports?frequency=monthly&on=2025-02-28')
  await signIn()
  const statement = page.getByRole('link', { name: 'View AUD statement' })
  await expect(statement).toHaveAttribute(
    'href',
    '/statement?date_from=2025-02-01&date_to=2025-02-28&currency=AUD',
  )
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  const go = page.getByRole('button', { name: 'Go', exact: true })
  await expect(go).toHaveCSS('height', '44px')
  await statement.click()
  const filters = page.getByRole('button', { name: 'Period & currency' })
  await expect(filters).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByText('Closing value', { exact: true }).first()).toBeInViewport()
  await expect(page.getByLabel('From', { exact: true })).toBeHidden()
  await filters.press('Enter')
  await expect(filters).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('From', { exact: true })).toBeVisible()
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2025-02-01')
  await expect(page.getByLabel('To', { exact: true })).toHaveValue('2025-02-28')
  const row = page
    .getByRole('table', { name: 'Statement positions' })
    .getByRole('row')
    .filter({ hasText: 'BHP' })
  await expect(row).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('searchbox', { name: 'Find a position' }).fill('no match')
  await expect(row).toBeHidden()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export positions CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('portview-positions-AUD-2025-02-01-2025-02-28.csv')
  expect(await readFile(await file.path(), 'utf8')).toContain('BHP')
  await page.emulateMedia({ media: 'print' })
  await expect(row).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print / Save PDF' })).toBeHidden()
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('button', { name: 'Compare with broker' }).click()
  const cash = page
    .getByRole('table', { name: 'Opening and closing balances' })
    .getByRole('row', { name: /^Cash/ })
    .getByRole('cell')
    .last()
  const closingCash = (await cash.getByText(/^\$/).innerText()).replace(/[$,]/g, '')
  expect(closingCash).toMatch(/^\d+\.\d{2}$/)
  await page.getByLabel('Broker cash (AUD)').fill(closingCash)
  await page.getByRole('button', { name: 'Compare balances' }).click()
  await expect(page.getByText('1 matched', { exact: true })).toBeVisible()
  await page.getByLabel('Broker cash (AUD)').fill(String(Number(closingCash) + 1))
  await page.getByRole('button', { name: 'Compare balances' }).click()
  await expect(page.getByText('1 difference', { exact: true })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Last month' }).click()
  await expect(page.getByRole('region', { name: 'Broker reconciliation' })).toBeHidden()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(filters).toHaveAttribute('aria-expanded', 'false')
  await filters.click()
  await expect(page.getByRole('button', { name: 'Refresh statement' })).toBeVisible()
  await expect(page.getByLabel('From', { exact: true })).not.toHaveValue('2025-02-01')
  await page.goBack()
  await expect(page).toHaveURL(/statement\?date_from=2025-02-01/)
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2025-02-01')
  await page.getByRole('link', { name: 'Delivery history' }).click()
  await expect(page.getByRole('heading', { name: 'Your report emails' })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
})

test('a portfolio manager can export filtered broker differences across pages on mobile', async ({
  page,
  signIn,
}) => {
  const url = '/statement?date_from=2025-02-01&date_to=2025-02-28&currency=AUD'
  await page.setViewportSize({ width: 320, height: 810 })
  await page.goto(url)
  await signIn('pm')
  await page.getByRole('button', { name: 'Compare with broker' }).click()
  const panel = page.getByRole('region', { name: 'Broker reconciliation' })
  const lines = Array.from(
    { length: 26 },
    (_, i) => 'PV' + String(i).padStart(2, '0') + ',1.000003',
  )
  const positions = panel.getByLabel('Broker positions CSV')
  await expect(positions).toHaveAccessibleDescription(
    /sample data only.*without uploading your file/,
  )
  await positions.setInputFiles({
    name: 'closing-positions.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['ticker,quantity', 'BHP.AX,10', 'OTHER,2', ...lines].join('\n')),
  })
  await panel.getByLabel('Broker cash (AUD)').fill('99.99')
  await panel.getByRole('button', { name: 'Compare balances' }).press('Enter')
  const results = panel.getByRole('heading', { name: 'Comparison results' })
  await expect(results).toBeFocused()
  await expect(results).toBeInViewport()
  const search = panel.getByRole('searchbox', { name: 'Search balances' })
  const download = panel.getByRole('button', { name: 'Export differences CSV' })
  await panel.getByLabel('Balance type').selectOption('positions')
  await panel.getByLabel('Comparison status').selectOption('Broker only')
  await search.fill('pv')
  await expect(panel.getByText('1–25 of 26')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await panel.getByRole('button', { name: 'Next' }).press('Enter')
  await expect(panel.getByRole('status').filter({ hasText: '26–26 of 26' })).toBeFocused()
  await expect(panel.getByText('PV25', { exact: true })).toBeVisible()
  const pending = page.waitForEvent('download')
  await download.click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('portview-broker-differences-AUD-2025-02-28.csv')
  const records = parse(await readFile(await file.path()), { columns: true })
  expect(records).toHaveLength(26)
  expect(records[0]).toMatchObject({
    ticker: 'PV00',
    as_of: '2025-02-28',
    currency: 'AUD',
    portview: '0',
    broker: '1.000003',
    difference: '1.000003',
    status: 'Broker only',
  })
  expect(records.at(-1)).toMatchObject({ ticker: 'PV25' })
  await search.fill('BHP')
  await expect(panel.getByText('No balances match these filters.')).toBeVisible()
  await expect(download).toBeDisabled()
  await panel.getByRole('button', { name: 'Clear filters' }).press('Enter')
  await expect(search).toBeFocused()
  await expect(page).toHaveURL(url)
  await page.emulateMedia({ media: 'print' })
  await expect(panel).toBeHidden()
  await expect(page.getByRole('table', { name: 'Statement positions' })).toBeVisible()
})

test('sign-in retains the statement period and currency and drops unrelated parameters', async ({
  page,
  signIn,
}) => {
  const url = '/statement?date_from=2025-02-01&date_to=2025-02-28&currency=AUD'
  await page.goto(url + '&extra=test')
  await signIn('analyst')
  await expect(page).toHaveURL(url)
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2025-02-01')
  await expect(page.getByRole('button', { name: 'Export positions CSV' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Print / Save PDF' })).toBeVisible()
  await page.getByRole('button', { name: 'Compare with broker' }).click()
  await page.getByLabel('Broker cash (AUD)').fill('0.01')
  await page.getByRole('button', { name: 'Compare balances' }).click()
  await expect(page.getByText('1 difference', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export differences CSV' })).toHaveCount(0)
})
