import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'

import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

for (const view of ['activity', 'balance history']) {
  test(`cash ${view} stays readable during a refresh`, async ({ page, signIn }) => {
    await page.setViewportSize({ width: 320, height: 850 })
    await page.goto('/cash')
    await signIn()
    await expect(page.getByText('Initial funding')).toBeVisible()
    const history = view === 'balance history'
    if (history) {
      await page.getByRole('button', { name: 'View AUD history' }).click()
      await page.getByRole('button', { name: /^Filters/ }).click()
      await page.getByText('View chart data').click()
    }
    const action = page.getByRole('button', {
      name: history ? 'View activity on 04 Feb 2025' : /Void deposit/,
    })
    const section = page.locator('section').filter({ has: action })
    await expect(action).toBeEnabled()

    let resume!: () => void
    const hold = new Promise<void>((resolve) => {
      resume = resolve
    })
    await page.route(
      history ? '**/api/cash/history?**' : '**/api/cash?**',
      async (route) => {
        await hold
        await route.continue()
      },
      { times: 1 },
    )
    try {
      if (history) await page.getByLabel('As of').fill('2025-02-05')
      else await page.getByLabel('Sort by').selectOption('amount')
      await expect(section).toHaveAttribute('aria-busy', 'true')
      await expect(section.getByText('Updating…')).toBeVisible()
      await expect(action).toBeVisible()
      await expect(action).toBeDisabled()
      await checkAccessibility(page)
    } finally {
      resume()
    }
    await expect(page.getByText('Updating…')).toHaveCount(0)
    if (history)
      await expect(page.getByRole('status').filter({ hasText: /– 05 Feb 2025/ })).toBeVisible()
    else await expect(action).toBeEnabled()
  })
}

test('Operations can sort, export and void one withdrawal without changing other cash', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  const record = page.getByRole('button', { name: 'Record transfer' })
  const dialog = page.getByRole('dialog')
  const table = page.getByRole('table', { name: 'Cash transactions' })
  const row = table.getByRole('row').filter({ hasText: 'April transfer' })
  await expect(table.getByText('Initial funding')).toBeVisible()
  await record.press('Enter')
  await dialog.getByLabel('Transfer type').selectOption('withdrawal')
  await dialog.getByLabel('Transfer date').fill('2025-04-15')
  await dialog.getByLabel('Amount').fill('99.97')
  await dialog.getByLabel('Reference').fill('April transfer')
  await dialog.getByRole('button', { name: 'Save transfer' }).click()
  await expect(row).toContainText('-$99.97')
  await expect(row).toContainText('$513.03')
  await expect(record).toBeFocused()

  await table.getByRole('button', { name: 'Amount' }).press('Enter')
  await expect(table.getByRole('columnheader', { name: 'Amount' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await expect(table.getByRole('row').nth(1)).toContainText('-$402.00')
  await expect(row).toContainText('$513.03')
  await page.getByLabel('Activity type').selectOption('withdrawal')
  await page.getByLabel('From date').fill('2025-04-01')
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(row).toContainText('$513.03')
  await expect(page.getByRole('region', { name: 'Cash summary' })).toContainText('$513.03')
  await checkAccessibility(page)
  const download = page.getByRole('button', { name: 'Export CSV' })
  await download.click()
  await expect(dialog.getByLabel('Transfer type')).toHaveValue('withdrawal')
  await expect(dialog.getByLabel('From (optional)')).toHaveValue('2025-04-01')
  const file = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  expect(parse(await readFile(await (await file).path()))).toEqual([
    ['effective_date', 'kind', 'currency', 'amount', 'reference'],
    ['2025-04-15', 'withdrawal', 'AUD', '99.97', 'April transfer'],
  ])
  await expect(download).toBeFocused()
  const remove = row.getByRole('button', { name: /Void withdrawal/ })
  await remove.click()
  await expect(dialog).toContainText('April transfer')
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await remove.press('Enter')
  await dialog.getByLabel('Reason for change').fill('Incorrect transfer on statement')
  await dialog.getByRole('button', { name: 'Confirm void' }).click()
  await expect(page.getByText('No entries match these filters.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cash', exact: true })).toBeFocused()
  await expect(page.getByRole('region', { name: 'Cash summary' })).toContainText('$613.00')
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(table.getByText('Initial funding')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Currency', exact: true })).toBeFocused()
  await expect(row).toHaveCount(0)
})

test('daily closes include hidden entries and open the selected day read-only', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  await page.getByLabel('Activity type').selectOption('dividend')
  await page.getByLabel('From date').fill('2025-01-03')
  await page.getByLabel('As of').fill('2025-02-05')
  const table = page.getByRole('table', { name: 'Cash transactions' })
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByRole('row').nth(1)).toContainText('$613.00')
  await page.getByRole('button', { name: 'View AUD history' }).click()
  await expect(
    page.getByRole('img', { name: 'Closing balance by date in AUD' }).locator('canvas'),
  ).toBeVisible()
  await expect(page.getByText('AUD closing balance')).toBeVisible()
  await expect(page.getByText('$1,000.00', { exact: true })).toBeVisible()
  await expect(page.getByText('-$387.00', { exact: true })).toBeVisible()
  await expect(page.getByText('Record transfer')).toHaveCount(0)
  await page.getByText('View chart data').click()
  const figures = page.getByRole('table', { name: 'Closing balance by date in AUD' })
  await expect(figures.getByText('Carried forward')).toHaveCount(1)
  await expect(figures.getByRole('row', { name: /03 Jan 2025/ })).toContainText('$598.00')
  await checkAccessibility(page)
  await figures.getByRole('button', { name: 'View activity on 03 Jan 2025' }).press('Enter')
  await expect(page.getByLabel('From date')).toHaveValue('2025-01-03')
  await expect(page.getByLabel('As of')).toHaveValue('2025-01-03')
  await expect(page.getByLabel('Activity type')).toHaveValue('')
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByRole('row').nth(1)).toContainText('-$402.00')
  await expect(page.getByText('Import history')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show current cash' }).click()
  await expect(page.getByRole('button', { name: 'Record transfer' })).toBeEnabled()
  await expect(page.getByRole('heading', { name: 'Cash', exact: true })).toBeFocused()
  await expect(table.getByText('Initial funding')).toBeVisible()
})

test('mobile analysts can filter and sort cash cards and inspect the closing line', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 850 })
  await page.goto('/cash')
  await signIn('analyst')
  const entries = page.getByRole('list', { name: 'Cash transactions' })
  await expect(entries.getByText('Initial funding')).toBeVisible()
  await expect(page.getByText('Record transfer')).toHaveCount(0)
  await expect(page.getByText('Export CSV')).toHaveCount(0)
  await page.getByLabel('Sort by').selectOption('amount')
  await expect(entries.getByRole('listitem').first()).toContainText('-$402.00')
  await page.getByRole('button', { name: 'Sort descending' }).click()
  await expect(entries.getByRole('listitem').first()).toContainText('Initial funding')
  await page.getByRole('button', { name: /^Filters/ }).click()
  await page.getByLabel('Activity type').selectOption('transfers')
  await expect(entries.getByRole('listitem')).toHaveCount(1)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Balance history' }).click()
  await page.getByLabel('As of').fill('2025-02-05')
  await expect(page.getByRole('status').filter({ hasText: /– 05 Feb 2025/ })).toBeVisible()
  await page.getByRole('button', { name: '30D' }).click()
  await expect(page.getByLabel('From date')).toHaveValue('2025-01-07')
  await expect(page.getByText('$598.00', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Closing balance by date in AUD' })).toBeVisible()
  await page.getByText('View chart data').click()
  const figures = page.getByRole('list', { name: 'Closing balance by date in AUD' })
  const day = figures.getByRole('listitem').filter({ hasText: '04 Feb 2025' })
  await expect(day).toContainText('+$15.00')
  await expect(day).toContainText('$613.00')
  const activity = day.getByRole('button', { name: 'View activity on 04 Feb 2025' })
  await expect(activity).toBeVisible()
  await expectNoHorizontalOverflow(figures)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.setViewportSize({ width: 1024, height: 850 })
  await expect(page.getByRole('table', { name: 'Closing balance by date in AUD' })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 850 })
  await activity.press('Enter')
  await expect(page.getByLabel('As of')).toHaveValue('2025-02-04')
  await expect(page.getByText('AUD · 04 Feb 2025', { exact: true })).toBeVisible()
  await expect(entries.getByRole('listitem')).toHaveCount(1)
  await expect(entries.getByText('BHP')).toBeVisible()
  await page.getByRole('button', { name: 'Back to balance history' }).press('Enter')
  await expect(activity).toBeFocused()
  await expect(page.getByLabel('From date')).toHaveValue('2025-01-07')
  await expect(page.getByLabel('As of')).toHaveValue('2025-02-05')
  await expect(page.getByRole('button', { name: '30D' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Back to balance history' })).toHaveCount(0)
})
