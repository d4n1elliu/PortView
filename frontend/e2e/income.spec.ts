import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('Operations can record a distribution, filter and export it, then void it', async ({
  page,
  signIn,
}) => {
  await page.goto('/income')
  await signIn()
  const table = page.getByRole('table', { name: 'Income payments' })
  const dialog = page.getByRole('dialog')
  const record = page.getByRole('button', { name: 'Record income' })
  const summary = page.getByRole('region', { name: 'Income summary' })
  await expect(table.getByRole('row', { name: /BHP.*15\.00/ })).toBeVisible()
  await expect(record).toBeEnabled()
  await record.press('Enter')
  await dialog.getByLabel('Security').selectOption('BHP')
  await dialog.getByLabel('Payment type').selectOption('distribution')
  await dialog.getByLabel('Payment date').fill('2025-03-17')
  await dialog.getByLabel('Net cash received').fill('6.75')
  await dialog.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Payment recorded.')).toBeVisible()
  await expect(record).toBeFocused()
  await expect(summary.getByText('$21.75')).toBeVisible()
  await expect(table.getByRole('row').nth(1)).toContainText('AUD $6.75')

  const sort = table.getByRole('button', { name: 'Net cash' })
  await sort.press('Enter')
  await expect(table.getByRole('columnheader', { name: 'Net cash' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await sort.press('Enter')
  await expect(table.getByRole('row').nth(1)).toContainText('AUD $15.00')
  await page.getByLabel('Income type').selectOption('distribution')
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByRole('row').nth(1)).toContainText('AUD $6.75')
  await expect(summary.getByText('100.0%')).toBeVisible()
  await checkAccessibility(page)

  await page.getByRole('button', { name: 'Export CSV' }).click()
  await expect(dialog.getByLabel('Payment type')).toHaveValue('distribution')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  const data = await readFile(await (await download).path())
  expect(parse(data)).toEqual([
    ['ticker', 'paid_on', 'kind', 'amount', 'currency'],
    ['BHP', '2025-03-17', 'distribution', '6.75', 'AUD'],
  ])
  await page.getByRole('button', { name: 'Import history' }).click()
  await expect(table).toHaveCount(0)
  await page.getByRole('button', { name: 'Payments', exact: true }).click()
  await expect(page.getByLabel('Income type')).toHaveValue('distribution')
  await expect(table.getByRole('columnheader', { name: 'Net cash' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  const cancel = table.getByRole('button', { name: /Void BHP payment/ })
  await cancel.click()
  await expect(dialog).toContainText('AUD $6.75')
  await page.keyboard.press('Escape')
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await dialog.getByLabel('Reason for change').fill('Replace distribution')
  await dialog.getByRole('button', { name: 'Confirm void' }).click()
  await expect(page.getByText('No payments match these filters.')).toBeVisible()
  await expect(summary).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Income', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(table.getByRole('row', { name: /BHP.*15\.00/ })).toBeVisible()
})

test('income payments stay readable while a sort is pending', async ({ page, signIn }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/income')
  await signIn('analyst')
  const cards = page.getByRole('list', { name: 'Income payments' })
  const history = page.locator('section').filter({ has: cards })
  await expect(cards.getByText('AUD $15.00')).toBeVisible()
  await page.getByRole('button', { name: /Filters and sort/ }).click()

  let resume!: () => void
  const hold = new Promise<void>((resolve) => {
    resume = resolve
  })
  await page.route(
    '**/api/income?**',
    async (route) => {
      await hold
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await page.getByLabel('Sort by').selectOption('amount')
    await expect(history).toHaveAttribute('aria-busy', 'true')
    await expect(history.getByText('Updating…')).toBeVisible()
    await expect(cards.getByText('AUD $15.00')).toBeVisible()
    await checkAccessibility(page)
  } finally {
    resume()
  }
  await expect(history).toHaveAttribute('aria-busy', 'false')
  await expect(history.getByText('Updating…')).toHaveCount(0)
})

test('mobile analysts can trace a chart back to its payments and change layouts', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/income')
  await signIn('analyst')
  const cards = page.getByRole('list', { name: 'Income payments' })
  const filters = page.getByRole('button', { name: /Filters and sort/ })
  await expect(cards.getByText('AUD $15.00')).toBeVisible()
  await expect(page.getByText('Read only')).toBeVisible()
  await expect(cards.getByText('Void')).toHaveCount(0)
  await expectNoHorizontalOverflow(page.locator('html'))
  await filters.click()
  await page.getByLabel('Calendar year').selectOption('2025')
  await page.getByLabel('Sort by').selectOption('amount')
  await page.getByRole('button', { name: 'Sort descending' }).click()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Analytics' }).click()
  await page.getByRole('button', { name: 'Payment type' }).click()
  await expect(
    page
      .getByRole('img', { name: 'Monthly dividends and distributions in AUD for 2025' })
      .locator('canvas'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Sector' }).click()
  await expect(page.getByRole('list', { name: 'Income by sector in AUD' })).toContainText('100.0%')
  await page.getByRole('button', { name: 'Holding' }).click()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'View payments for BHP' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Income', exact: true })).toBeFocused()
  await expect(cards.getByText('AUD $15.00')).toBeVisible()
  await expect(filters).toContainText('BHP · 2025')
  await filters.click()
  await expect(page.getByLabel('Ticker', { exact: true })).toHaveValue('BHP')
  await expect(page.getByLabel('Calendar year')).toHaveValue('2025')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: 'Net cash' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  await expectNoHorizontalOverflow(page.locator('html'))
})
