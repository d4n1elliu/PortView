import { expect, test } from './fixtures.ts'

test('Operations can skip duplicate trades, review the import and roll it back', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn()
  const file = {
    name: 'daily-trades.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'trade_date,ticker,side,quantity,price,fees',
        '2025-01-03,BHP,BUY,10,40,2',
        '2025-01-10,CBA,BUY,2,100,1',
        '2025-01-10,CBA,BUY,2,100,1',
      ].join('\n'),
    ),
  }
  async function preview() {
    await page.getByRole('button', { name: 'Import CSV' }).click()
    const input = page.getByLabel('CSV file')
    await expect(input).toHaveAccessibleDescription(
      /sample data only.*sends your CSV to the server/,
    )
    await input.setInputFiles(file)
    await page.getByRole('button', { name: 'Preview trades' }).click()
  }

  await preview()
  await expect(page.getByText('Already saved')).toBeVisible()
  await expect(page.getByText('Same as row 3')).toBeVisible()
  await expect(page.getByLabel('Include row 2')).not.toBeChecked()
  await expect(page.getByLabel('Include row 4')).not.toBeChecked()
  await expect(page.getByText('1 buy · 0 sells · 2 skipped')).toBeVisible()
  await page.getByRole('button', { name: 'Confirm import (1)' }).click()
  await expect(page.getByText('Imported 1 trade from daily-trades.csv.')).toBeVisible()
  await expect(page.getByLabel('CSV file')).toBeHidden()
  const activity = page.getByRole('region', { name: 'Trade activity' })
  await expect(activity.getByText('2 buys')).toBeVisible()
  await expect(activity.getByText('$600.00')).toBeVisible()
  await page.reload()
  const imported = page.getByRole('link', { name: 'CBA', exact: true })
  await expect(imported).toHaveCount(1)
  await preview()
  await expect(page.getByRole('alert')).toContainText('This file was already imported')

  await page.getByRole('button', { name: 'Close import' }).click()
  await page.getByRole('button', { name: 'Import history' }).click()
  await page.getByRole('button', { name: /daily-trades\.csv/ }).click()
  const review = page.getByRole('dialog', { name: /Review import/ })
  await expect(review.getByRole('link', { name: 'CBA' })).toBeVisible()
  await review.getByLabel('Reason for change').fill('Wrong broker statement')
  await review.getByRole('button', { name: 'Confirm rollback' }).click()
  await expect(page.getByText('Import rolled back.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'BHP', exact: true })).toBeVisible()
  await expect(imported).toHaveCount(0)
  await expect(activity.getByText('$400.00')).toBeVisible()
  await page.getByRole('button', { name: 'Audit history' }).click()
  await page.getByText(/Rolled back batch #/).click()
  await expect(page.getByText('Wrong broker statement')).toBeVisible()
})

test('cash history persists transfers and prevents a historical shortfall', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  const record = page.getByRole('button', { name: 'Record transfer' })
  const form = page.getByRole('dialog', { name: 'Record transfer' })
  const save = form.getByRole('button', { name: 'Save transfer' })
  await record.click()
  await form.getByLabel('Transfer date').fill('2024-12-20')
  await form.getByLabel('Amount').fill('500')
  await form.getByLabel('Reference').fill('December deposit')
  await save.click()
  await expect(page.getByText('December deposit')).toBeVisible()
  await expect(record).toBeFocused()

  await record.click()
  await form.getByLabel('Transfer type').selectOption('withdrawal')
  await form.getByLabel('Transfer date').fill('2024-12-23')
  await form.getByLabel('Reference').fill('December withdrawal')
  await form.getByLabel('Amount').fill('501')
  await save.click()
  await expect(form.getByRole('alert')).toContainText('AUD shortfall of 1.00 on 2024-12-23')
  await form.getByLabel('Amount').fill('125.50')
  await save.click()
  await expect(page.getByText('December withdrawal')).toBeVisible()
  await expect(record).toBeFocused()

  await page.reload()
  await page.getByLabel('As of').fill('2024-12-31')
  await expect(page.getByText('Through 31 Dec 2024')).toBeVisible()
  const summary = page.getByRole('region', { name: 'Cash summary' })
  await expect(summary.getByText('$374.50', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('table', { name: 'Cash transactions' }).locator('tbody tr'),
  ).toHaveCount(2)
  await expect(record).toHaveCount(0)
})
