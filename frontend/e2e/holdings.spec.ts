import {
  checkAccessibility,
  expectNoHorizontalOverflow,
  expectTableScroll,
} from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('mobile cards retain historical filters, selected fields and sorting across layouts', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/holdings')
  await signIn()
  const cards = page.getByRole('list', { name: 'Portfolio positions' })
  const ticker = cards.getByRole('link', { name: 'BHP' })
  await expect(ticker).toHaveAttribute('href', '/securities/BHP')
  await expect(cards.getByText('Stale')).toBeVisible()
  await cards.getByText('Position details').click()
  await expect(cards.getByText('Avg cost')).toBeVisible()
  await expect(cards.getByText('100.0%')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByLabel('As at', { exact: true }).fill('2025-02-03')
  await expect(page.getByText('Up to date')).toBeVisible()
  await expect(cards.getByText('Stale')).toHaveCount(0)
  await expect(cards.getByText('+12.50%')).toContainText('31 Jan 2025 to 03 Feb 2025')
  await page.getByLabel('Sort by').selectOption('day_change')
  await page.getByRole('button', { name: 'Sort descending' }).click()
  const columns = page.getByRole('button', { name: 'Columns', exact: true })
  await columns.click()
  const dialog = page.getByRole('dialog', { name: 'Choose columns' })
  await expect(dialog.getByRole('checkbox', { name: 'Security' })).toBeDisabled()
  await dialog.getByLabel('Day change').uncheck()
  await expect(dialog.getByRole('status')).toContainText('restore ticker order')
  await checkAccessibility(page)
  await page.keyboard.press('Escape')
  await expect(columns).toBeFocused()
  await expect(cards.getByText('Day change')).toBeVisible()
  await columns.click()
  await dialog.getByLabel('Weight').uncheck()
  await dialog.getByRole('button', { name: 'Apply columns' }).click()
  await expect(cards.getByText('Weight')).toHaveCount(0)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: 'Day change' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  const change = page.getByRole('table').getByText('+12.50%')
  await expect(change).toBeVisible()
  await expect(change).toContainText('31 Jan 2025 to 03 Feb 2025')
  await expectTableScroll(page, 'Portfolio positions')
  await expect(page.getByRole('columnheader', { name: 'Weight' })).toHaveCount(0)
  await expect(page.getByLabel('As at', { exact: true })).toHaveValue('2025-02-03')
  await columns.click()
  await dialog.getByLabel('Day change').uncheck()
  await dialog.getByRole('button', { name: 'Apply columns' }).click()
  await expect(page.getByRole('columnheader', { name: 'Day change' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await expect(page.getByLabel('Sort by')).toHaveValue('ticker')
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.getByRole('button', { name: 'Back to today' }).click()
  await expect(cards.getByText('Stale')).toBeVisible()
})
