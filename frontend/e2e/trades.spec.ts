import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({
  trace: 'off',
  screenshot: 'off',
  viewport: { width: 320, height: 600 },
  hasTouch: true,
  isMobile: true,
})

test('the mobile ledger keeps its filters and sort across sections, layouts and CSV export', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn()
  const cards = page.getByRole('list', { name: 'Trade records' })
  await expect(cards.getByRole('link', { name: 'BHP' })).toBeVisible()
  await expect(cards.getByText('$400.00')).toBeVisible()
  await expect(cards.getByText('$2.00')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  const activity = page.getByRole('region', { name: 'Trade activity' })
  await activity.getByRole('button', { name: /Trade values/ }).tap()
  await expect(activity.getByText('$400.00')).toBeVisible()
  await expect(activity.getByText('$2.00')).toBeVisible()

  await page.getByRole('button', { name: 'Filters and sort' }).tap()
  const side = page.getByLabel('Side', { exact: true })
  await side.selectOption('SELL')
  await expect(page.getByText('No trades match the filters.')).toBeVisible()
  await expect(activity.getByText('0 trades')).toBeVisible()
  await expect(activity.getByText('$400.00')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear filters' }).tap()
  await expect(cards).toBeVisible()
  await side.selectOption('BUY')
  const sort = page.getByLabel('Sort by')
  await sort.selectOption('gross')
  await page.getByRole('button', { name: 'Sort descending' }).tap()
  await expect(activity.getByText('Filtered activity')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)

  for (const name of ['Import history', 'Corporate actions', 'Audit history']) {
    await page.getByRole('button', { name }).press('Enter')
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(cards).toHaveCount(0)
    await expectNoHorizontalOverflow(page.locator('html'))
  }
  await page.getByRole('button', { name: 'Ledger', exact: true }).tap()
  await expect(side).toHaveValue('BUY')
  await expect(sort).toHaveValue('gross')
  await page.getByRole('button', { name: 'Table', exact: true }).tap()
  await expect(page.getByRole('columnheader', { name: 'Trade value' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  await expectNoHorizontalOverflow(page.locator('html'))

  const request = page.waitForRequest('**/api/trades/export?**')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).tap()
  const url = new URL((await request).url())
  expect(Object.fromEntries(url.searchParams)).toEqual({
    side: 'BUY',
    sort: 'gross',
    order: 'desc',
  })
  const file = await download
  expect(file.suggestedFilename()).toBe('trades.csv')
  const rows = parse(await readFile(await file.path()), { columns: true, bom: true })
  expect(rows).toEqual([expect.objectContaining({ ticker: 'BHP', side: 'BUY' })])
})

test('audit links open history and trade dialogs return keyboard focus to their triggers', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn()
  await page.goto('/trades#audit')
  await expect(page.getByRole('heading', { name: 'Audit history' })).toBeVisible()
  await page.getByRole('button', { name: 'Ledger', exact: true }).press('Enter')
  await expect(page).toHaveURL('/trades')
  await expect(page.getByRole('list', { name: 'Trade records' })).toBeVisible()
  for (const [trigger, action] of [
    ['Record trade', 'Save trade'],
    ['Correct BHP trade 1', 'Save correction'],
    ['Void BHP trade 1', 'Void trade'],
  ]) {
    const button = page.getByRole('button', { name: trigger })
    await expect(button).toBeEnabled()
    await button.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: action })).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(dialog)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(button).toBeFocused()
  }
  await expect(page.getByRole('link', { name: 'BHP' })).toBeVisible()
})
