import { readFile } from 'node:fs/promises'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({
  portfolio: 'empty',
  viewport: { width: 320, height: 850 },
  isMobile: true,
  hasTouch: true,
  trace: 'off',
  screenshot: 'off',
})

test('Operations can preview, import and roll back a statement from Cash', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  const empty = page.getByText(/No cash activity yet/)
  await expect(empty).toBeVisible()
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Import CSV' }).tap()
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  const download = page.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Download CSV template' }).tap()
  const template = await download
  const header = (await readFile(await template.path(), 'utf8')).trim()
  expect(header).toBe('effective_date,kind,currency,amount,reference')
  const file = [
    header,
    '2025-01-02,deposit,AUD,1200.15,Opening deposit',
    '2025-01-02,deposit,aud,1200.15,Opening deposit',
    '2025-01-03,withdrawal,AUD,25.50,Transfer out',
  ].join('\n')
  await dialog.getByLabel('Cash CSV file').setInputFiles({
    name: 'statement.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(file),
  })
  await dialog.getByRole('button', { name: 'Preview transfers' }).tap()
  await expect(dialog.getByText(/2 new transfers · 1 skipped/)).toBeVisible()
  await expect(dialog.getByText('$1,174.65')).toBeVisible()
  await expect(empty).toBeVisible()
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await expectNoHorizontalOverflow(dialog)
  await expect(dialog.getByRole('listitem')).toHaveCount(3)
  await page.setViewportSize({ width: 320, height: 850 })
  await dialog.getByLabel('Show duplicates only').tap()
  await expect(dialog.getByText(/Same as row 2/)).toBeVisible()
  await expect(dialog.getByRole('listitem')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Confirm import (2)' }).tap()
  await expect(page.getByText(/Imported 2 transfers from statement.csv/)).toBeVisible()
  await expect(page.getByText(/No cash issues found/)).toBeVisible()
  await expect(page.getByText('Opening deposit')).toHaveCount(1)
  await expectNoHorizontalOverflow(page.locator('html'))
  const history = page.getByRole('button', { name: 'Import history' })
  await history.tap()
  const batch = page.getByRole('button', { name: /statement\.csv/ })
  await expect(batch).toBeVisible()
  await expectNoHorizontalOverflow(page.getByRole('list', { name: 'Cash imports' }))
  await batch.tap()
  await expect(dialog.getByText(/2 active transfers/)).toBeVisible()
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  await dialog.getByLabel('Reason for change').fill('Replaced broker statement')
  await dialog.getByRole('button', { name: 'Confirm rollback' }).tap()
  await expect(page.getByText(/Rolled back cash import/)).toBeVisible()
  await expect(empty).toBeVisible()
  await expect(page.getByText(/No cash issues found/)).toBeVisible()
  await history.tap()
  await batch.tap()
  await expect(dialog.getByText('Rolled back', { exact: true })).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: 'Confirm rollback' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).tap()
  await page.getByRole('link', { name: 'audit history' }).tap()
  const event = page.locator('details').filter({ hasText: 'Replaced broker statement' })
  await event.getByText(/Rolled back cash import #/).click()
  await expect(page.getByText('Replaced broker statement')).toBeVisible()
  await expect(
    page
      .locator('details')
      .filter({ hasText: 'statement.csv' })
      .getByText(/Imported cash transfers #/),
  ).toBeVisible()
})

test('concurrent confirmations of one statement save only one batch', async ({ page, signIn }) => {
  await page.goto('/cash')
  await signIn()
  const file = {
    name: 'concurrent.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('effective_date,kind,currency,amount\n2025-02-10,deposit,AUD,42.30'),
  }
  const path = '/api/cash/import'
  const preview = await page.request.post(path + '/preview', { multipart: { file } })
  await expect(preview).toBeOK()
  const { review } = await preview.json()
  const confirm = () => page.request.post(path, { multipart: { file, review } })
  const replies = await Promise.all([confirm(), confirm()])
  expect(replies.map((response) => response.status()).sort()).toEqual([201, 409])
  const { items } = await (await page.request.get('/api/cash/imports')).json()
  const saved = items.filter((row: { file_name: string }) => row.file_name === file.name)
  expect(saved).toHaveLength(1)
  expect(saved[0].row_count).toBe(1)
  const rollback = await page.request.post('/api/cash/imports/' + saved[0].id + '/rollback', {
    data: { revision: saved[0].revision, reason: 'Restore empty portfolio' },
  })
  await expect(rollback).toBeOK()
})
