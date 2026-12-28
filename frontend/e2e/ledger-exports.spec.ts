import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

const ledgers = [
  {
    pageName: 'Cash',
    path: '/cash',
    unit: 'transfers',
    row: ['2025-01-02', 'deposit', 'AUD', '1000.00', 'Initial funding'],
  },
  {
    pageName: 'Income',
    path: '/income',
    unit: 'payments',
    row: ['BHP', '2025-02-04', 'dividend', '15.00', 'AUD'],
  },
]

for (const { pageName, path, unit, row } of ledgers) {
  test(
    'Operations can download and preview ' + pageName + ' without saving duplicates',
    async ({ page, signIn }) => {
      await page.setViewportSize({ width: 320, height: 850 })
      await page.goto(path)
      await signIn()
      const open = page.getByRole('button', { name: 'Export CSV' })
      await expect(open).toBeEnabled()
      await expectNoHorizontalOverflow(page.locator('html'))
      if (path === '/income') {
        await page.getByRole('button', { name: /Filters and sort/ }).click()
        await page.getByLabel('Calendar year').selectOption('2025')
        await page.getByLabel('Ticker', { exact: true }).selectOption('BHP')
      } else {
        await page.getByRole('button', { name: /^Filters/ }).click()
        await page.getByLabel('Currency').selectOption('AUD')
      }
      await open.click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toHaveAccessibleName('Export ' + pageName.toLowerCase() + ' ' + unit)
      await expectNoHorizontalOverflow(dialog)
      await checkAccessibility(page)
      if (path === '/income') {
        await expect(dialog.getByLabel('Ticker')).toHaveValue('BHP')
        await expect(dialog.getByLabel('From')).toHaveValue('2025-01-01')
        await expect(dialog.getByLabel(/^To/)).toHaveValue('2025-12-31')
      } else {
        await expect(dialog.getByLabel('Currency')).toHaveValue('AUD')
      }
      const download = page.waitForEvent('download')
      await dialog.getByRole('button', { name: 'Download CSV' }).click()
      const file = await download
      expect(file.suggestedFilename()).toBe(
        'portview-' + pageName.toLowerCase() + '-' + unit + '.csv',
      )
      const buffer = await readFile(await file.path())
      await expect(dialog).not.toBeVisible()
      await expect(open).toBeFocused()
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.getByRole('button', { name: 'Import CSV' }).click()
      const template = page.waitForEvent('download')
      await dialog.getByRole('link', { name: 'Download CSV template' }).click()
      const templateFile = await template
      const [columns] = parse(await readFile(await templateFile.path()))
      expect(parse(buffer)).toEqual([columns, row])
      const input = dialog.getByLabel(pageName + ' CSV file')
      await expect(input).toHaveAccessibleDescription(
        /sample data only.*sends your CSV to the server/,
      )
      await input.setInputFiles({
        name: file.suggestedFilename(),
        mimeType: 'text/csv',
        buffer,
      })
      await dialog.getByRole('button', { name: 'Preview ' + unit }).click()
      await expect(dialog.getByText('0 new ' + unit + ' · 1 skipped.')).toBeVisible()
      await expect(dialog.getByText(/Saved #/)).toBeVisible()
      await expect(dialog.getByRole('button', { name: /Confirm import/ })).toHaveCount(0)
    },
  )
}

test('portfolio managers can export income and respect the cash history cutoff', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn('pm')
  const open = page.getByRole('button', { name: 'Export CSV' })
  await expect(open).toBeEnabled()
  await expect(page.getByText('Record transfer')).toHaveCount(0)
  await page.getByLabel('As of').fill('2025-01-01')
  await open.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('To', { exact: true })).toHaveValue('2025-01-01')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('No transfers match these filters.')
  await checkAccessibility(page)
  await page.keyboard.press('Escape')
  await page.goto('/income')
  await open.click()
  await expect(page.getByText('Import CSV')).toHaveCount(0)
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  expect((await download).suggestedFilename()).toBe('portview-income-payments.csv')
})

test('analysts can review both ledgers without export access', async ({ page, signIn }) => {
  await page.goto('/cash')
  await signIn('analyst')
  for (const { path } of ledgers) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Import history' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
    expect((await page.request.get('/api' + path + '/export')).status()).toBe(403)
  }
})
