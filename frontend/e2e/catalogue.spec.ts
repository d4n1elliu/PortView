import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ portfolio: 'catalogue', trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

const name = 'Securities in the catalogue'

test('managers can revisit a sorted page of securities from price history', async ({
  page,
  signIn,
}) => {
  const path = '/securities?sector=Industrials&asset_class=Equity&sort=close&order=desc&page='
  await page.goto(path + '99')
  await signIn('pm')
  const table = page.getByRole('table', { name })
  await expect(page).toHaveURL(path + '2')
  await expect(page.getByText('26–27 of 27')).toBeVisible()
  await expect(table.getByRole('link')).toHaveText(['SEC02', 'SEC01'])
  await expect(table.getByRole('columnheader', { name: 'Latest close' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  await expect(page.getByRole('button', { name: 'Add security' })).toHaveCount(0)
  await expect(table.getByRole('columnheader', { name: 'Actions' })).toHaveCount(0)
  const ticker = page.getByRole('link', { name: 'SEC01', exact: true })
  await ticker.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'SEC01' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to catalogue' }).press('Enter')
  await expect(page).toHaveURL(path + '2')
  await expect(ticker).toBeFocused()
  await page.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Securities', exact: true })).toBeFocused()
  await expect(table.getByRole('link').first()).toHaveText('SEC27')
  await table.getByRole('button', { name: 'Latest close' }).press('Enter')
  await expect(table.getByRole('link').first()).toHaveText('SEC01')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  const cards = page.getByRole('list', { name })
  await expect(cards.getByRole('link')).toHaveText(['SEC26', 'SEC27'])
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
  await expect(cards.getByRole('link')).toHaveText(['SEC26', 'SEC27'])
  await checkAccessibility(page)
})

test('mobile analysts can isolate price gaps, sort cards and clear filters', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 690 })
  await page.goto('/securities')
  await signIn('analyst')
  const cards = page.getByRole('list', { name })
  const coverage = page.getByRole('group', { name: 'Price coverage' })
  await expect(cards.getByRole('listitem')).toHaveCount(25)
  await expect(cards.getByRole('button')).toHaveCount(0)
  await expect(page.getByText('Read only')).toBeVisible()
  await page.getByRole('button', { name: /Filters and sort/ }).click()
  await page.getByRole('combobox', { name: 'Sector', exact: true }).selectOption('Industrials')
  await page.getByRole('combobox', { name: 'Asset class', exact: true }).selectOption('Equity')
  await page.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption('close')
  await page.getByRole('button', { name: 'Sort descending' }).click()
  await expect(cards.getByRole('link').first()).toHaveText('SEC27')
  await expect(coverage.getByRole('button', { name: /Current prices/ })).toContainText('26')
  await coverage.getByRole('button', { name: /Stale prices/ }).click()
  await expect(cards.getByRole('listitem')).toHaveCount(1)
  await expect(cards).toContainText('$27.00')
  await expect(page.getByRole('combobox', { name: 'View', exact: true })).toHaveValue('stale')
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  const search = page.getByRole('searchbox', { name: 'Search securities' })
  await expect(search).toBeFocused()
  await search.fill('vas.ax')
  await page.getByRole('combobox', { name: 'View', exact: true }).selectOption('review')
  await expect(cards.getByText('Benchmark')).toBeVisible()
  await expect(cards.getByText('Missing')).toBeVisible()
  await coverage.getByRole('button', { name: /Current prices/ }).click()
  await expect(page.getByText('No securities match your search.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByText('1–25 of 37')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
})

test('Operations can add, correct, archive and restore a listing while protected tickers stay active', async ({
  page,
  signIn,
}) => {
  await page.goto('/securities')
  await signIn()
  const search = page.getByRole('searchbox', { name: 'Search securities' })
  await search.fill('vas.ax')
  await expect(page.getByRole('button', { name: 'Edit VAS' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Archive VAS' })).toHaveCount(0)
  await search.fill('BHP')
  await page.getByRole('button', { name: 'Archive BHP' }).click()
  const dialog = page.getByRole('dialog')
  const reason = dialog.getByLabel('Reason for change')
  await reason.fill('Check linked holdings')
  await dialog.getByRole('button', { name: 'Archive security' }).click()
  await expect(dialog.getByRole('alert')).toContainText('linked records')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Add security' }).click()
  await dialog.getByLabel('ASX ticker').fill('bhp.ax')
  await dialog.getByLabel('Security name').fill('Test listing')
  await dialog.getByLabel('Sector').fill('Materials')
  await dialog.getByRole('button', { name: 'Add security' }).click()
  await expect(dialog.getByRole('alert')).toContainText('already exists')
  await dialog.getByLabel('ASX ticker').fill('pvtst.ax')
  await dialog.getByRole('button', { name: 'Add security' }).click()
  await expect(page.getByText('PVTST added.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Record trade' })).toHaveAttribute(
    'href',
    '/trades?record=PVTST',
  )
  await expect(page.getByRole('link', { name: 'Manage on watchlist' })).toHaveAttribute(
    'href',
    '/watchlist?ticker=PVTST',
  )
  await page.getByRole('button', { name: 'Edit PVTST' }).click()
  await dialog.getByLabel('Security name').fill('Corrected listing')
  await reason.fill('Correct the name')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Corrected listing')).toBeVisible()
  await page.getByRole('button', { name: 'Archive PVTST' }).click()
  await reason.fill('Remove unused listing')
  await dialog.getByRole('button', { name: 'Archive security' }).click()
  await expect(page.getByRole('button', { name: 'Restore PVTST' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'PVTST' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Record trade' })).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Price coverage' })).toContainText(
    'No active prices',
  )
  await page.getByRole('button', { name: 'Restore PVTST' }).click()
  await reason.fill('Track this listing again')
  await dialog.getByRole('button', { name: 'Restore security' }).click()
  await expect(page.getByText('PVTST restored.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'PVTST' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'audit history' })).toHaveAttribute(
    'href',
    '/trades#audit',
  )
  await checkAccessibility(page)
})

test('the catalogue editor keeps the last field and actions reachable on a short phone', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 400 })
  await page.goto('/securities?q=BHP')
  await signIn()
  const edit = page.getByRole('button', { name: 'Edit BHP' })
  await edit.press('Enter')
  const dialog = page.getByRole('dialog')
  const last = dialog.getByLabel('Reason for change')
  await last.focus()
  await expect(last).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
})

test('closing the editor returns focus to the same action after cards become a table', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/securities?q=BHP')
  await signIn()
  await expect(page.getByRole('list', { name })).toBeVisible()
  const edit = page.getByRole('button', { name: 'Edit BHP' })
  await edit.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('table', { name })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
})
