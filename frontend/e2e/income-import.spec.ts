import { readFile } from 'node:fs/promises'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({
  viewport: { width: 320, height: 850 },
  isMobile: true,
  hasTouch: true,
  trace: 'off',
  screenshot: 'off',
})

test('Operations can review income, reconcile cash and roll back only the new payments', async ({
  page,
  signIn,
}) => {
  await page.goto('/income')
  await signIn()
  const original = page
    .getByRole('list', { name: 'Income payments' })
    .getByRole('listitem')
    .filter({ hasText: /BHP.*15\.00/ })
  await expect(original).toBeVisible()
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Import CSV' }).tap()
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  const download = page.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Download CSV template' }).tap()
  const template = await download
  const header = (await readFile(await template.path(), 'utf8')).trim()
  expect(header).toBe('ticker,paid_on,kind,amount,currency')
  const file = [
    header,
    'BHP,2025-03-05,dividend,12.30,AUD',
    'bhp,2025-03-05,Dividend,12.30,',
    'BHP,2025-03-06,distribution,3.25,AUD',
    'BHP,2025-02-04,dividend,15.00,AUD',
  ].join('\n')
  await dialog.getByLabel('Income CSV file').setInputFiles({
    name: 'income.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(file),
  })
  await dialog.getByRole('button', { name: 'Preview payments' }).tap()
  await expect(dialog.getByText(/2 new payments · 2 skipped/)).toBeVisible()
  await expect(dialog.getByText('$15.55')).toBeVisible()
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await expectNoHorizontalOverflow(dialog)
  await expect(dialog.getByRole('listitem')).toHaveCount(4)
  await page.setViewportSize({ width: 320, height: 850 })
  await dialog.getByLabel('Show duplicates only').tap()
  await expect(dialog.getByText('Same as row 2')).toBeVisible()
  await expect(dialog.getByText(/Saved #/)).toBeVisible()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Confirm import (2)' }).tap()
  await expect(
    page.getByText('Imported 2 payments from income.csv. Skipped 2 duplicates.'),
  ).toBeVisible()
  await expect(page.getByText('No cash issues found.')).toBeVisible()
  await expect(page.getByText(/Import #\d+ · Row [24]/)).toHaveCount(2)
  await expect(page.getByText('$30.55')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.getByRole('button', { name: /Filters and sort/ }).tap()
  await page.getByLabel('Calendar year').selectOption('2025')
  await page.getByRole('button', { name: 'Analytics' }).tap()
  await page.getByText('Monthly figures').tap()
  await expect(page.getByRole('row', { name: /^Mar / })).toContainText('$15.55')
  await page.goto('/cash')
  await expect(page.getByText('+$30.55')).toBeVisible()
  await expect(page.getByText(/^Income import #/)).toHaveCount(2)
  await page.goto('/income')
  const history = page.getByRole('button', { name: 'Import history' })
  const batch = page.getByRole('button', { name: /income\.csv/ })
  await history.tap()
  await expect(batch).toBeVisible()
  await expectNoHorizontalOverflow(page.getByRole('list', { name: 'Income imports' }))
  await batch.tap()
  await expect(dialog.getByText(/2 active payments/)).toBeVisible()
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  await dialog.getByLabel('Reason for change').fill('Replaced income statement')
  await dialog.getByRole('button', { name: 'Confirm rollback' }).tap()
  await expect(page.getByText(/Rolled back income import/)).toBeVisible()
  await expect(original).toBeVisible()
  await expect(page.getByText(/Import #\d+ · Row/)).toHaveCount(0)
  await history.tap()
  await batch.tap()
  await expect(dialog.getByText('Rolled back', { exact: true })).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: 'Confirm rollback' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).tap()
  await page.getByRole('link', { name: 'audit history' }).tap()
  const event = page.locator('details').filter({ hasText: 'Replaced income statement' })
  await event.getByText(/Rolled back income import #/).click()
  await expect(page.getByText('Replaced income statement')).toBeVisible()
  await expect(
    page
      .locator('details')
      .filter({ hasText: 'income.csv' })
      .getByText(/Imported income payments #/),
  ).toBeVisible()
  await page.goto('/cash')
  await expect(page.getByRole('definition').filter({ hasText: '+$15.00' })).toBeVisible()
  await expect(page.getByText(/^Income import #/)).toHaveCount(0)
})

test('Operations can correct a row error and cancel a preview by keyboard', async ({
  page,
  signIn,
}) => {
  await page.goto('/income')
  await signIn()
  const trigger = page.getByRole('button', { name: 'Import CSV' })
  await expect(trigger).toBeEnabled()
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog')
  const file = dialog.getByLabel('Income CSV file')
  const preview = dialog.getByRole('button', { name: 'Preview payments' })
  const review = async (currency: string) => {
    await file.setInputFiles({
      name: 'payments.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'ticker,paid_on,kind,amount,currency\nBHP,2025-02-21,distribution,21.12,' + currency,
      ),
    })
    await preview.press('Enter')
  }
  await review('USD')
  await expect(dialog.getByRole('alert')).toContainText('Row 2, currency')
  await expect(dialog.getByText(/Confirm import/)).toHaveCount(0)
  await expectNoHorizontalOverflow(dialog)
  await review('AUD')
  await expect(dialog.getByRole('button', { name: 'Confirm import (1)' })).toBeEnabled()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await page.getByRole('button', { name: 'Import history' }).press('Enter')
  await expect(
    page
      .getByRole('list', { name: 'Income imports' })
      .or(page.getByText('No files have been imported yet.')),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /payments\.csv/ })).toHaveCount(0)
})

test('simultaneous confirmations preserve one income batch', async ({ page, signIn }) => {
  await page.goto('/income')
  await signIn()
  const file = {
    name: 'simultaneous-income.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('ticker,paid_on,kind,amount\nBHP,2025-02-10,dividend,42.30'),
  }
  const path = '/api/income/import'
  const preview = await page.request.post(path + '/preview', { multipart: { file } })
  await expect(preview).toBeOK()
  const { review } = await preview.json()
  const confirm = () => page.request.post(path, { multipart: { file, review } })
  const replies = await Promise.all([confirm(), confirm()])
  expect(replies.map((response) => response.status()).sort()).toEqual([201, 409])
  const { items } = await (await page.request.get('/api/income/imports')).json()
  const saved = items.filter((row: { file_name: string }) => row.file_name === file.name)
  expect(saved).toHaveLength(1)
  expect(saved[0].row_count).toBe(1)
  const rollback = await page.request.post('/api/income/imports/' + saved[0].id + '/rollback', {
    data: { revision: saved[0].revision, reason: 'Restore original income' },
  })
  await expect(rollback).toBeOK()
})
