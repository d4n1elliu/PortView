import {
  checkAccessibility,
  expectNoHorizontalOverflow,
  expectTableScroll,
} from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ portfolio: 'empty', trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('watch unowned securities and compare targets across cards and the table', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/watchlist')
  await signIn('analyst')
  await expect(page.getByText('Your watchlist is empty')).toBeVisible()
  const add = page.getByRole('button', { name: 'Add security' })
  const dialog = page.getByRole('dialog')
  const cards = page.getByRole('list', { name: 'Watched securities' })
  const table = page.getByRole('table', { name: 'Watched securities' })
  await add.click()
  await dialog.getByLabel('Security').selectOption('BHP')
  await dialog.getByLabel('Closing price').selectOption('at_or_above')
  await dialog.getByLabel('Target price').fill('46.8')
  await dialog.getByRole('button', { name: 'Add security' }).click()
  await expect(cards.getByText('+4.0% to target')).toBeVisible()
  await add.click()
  await dialog.getByLabel('Security').selectOption('CBA')
  await dialog.getByLabel('Closing price').selectOption('at_or_below')
  await dialog.getByLabel('Target price').fill('99')
  await dialog.getByRole('button', { name: 'Add security' }).click()
  await expect(cards.getByText('-20.00%')).toBeVisible()
  await expect(cards.getByText('-1.0% to target')).toBeVisible()
  await page.getByLabel('Sort by').selectOption({ label: 'Nearest target' })
  await expect(cards.getByRole('link').first()).toHaveText('CBA')
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)

  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table.getByText('-20.00%')).toContainText(/from .+ to .+/)
  await expectTableScroll(page, 'Watched securities')

  await page.setViewportSize({ width: 1280, height: 820 })
  await expect(table.getByRole('columnheader', { name: 'Target distance' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await expect(table.getByRole('link').first()).toHaveText('CBA')
  await table.getByRole('button', { name: 'Target distance' }).press('Enter')
  await expect(table.getByRole('link').first()).toHaveText('BHP')
  const edit = table.getByRole('button', { name: 'Edit target for CBA' })
  await edit.press('Enter')
  await expect(dialog).toHaveAccessibleName('Edit CBA')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(edit).toBeFocused()
  await edit.click()
  await dialog.getByLabel('Target price').fill('100')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(table.getByText('Reached')).toBeVisible()
  await page.getByRole('button', { name: /Targets reached/ }).click()
  await expect(page).toHaveURL('/watchlist?status=reached')
  await expect(table.getByRole('link')).toHaveText(['CBA'])
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await table.getByRole('button', { name: 'Remove CBA' }).click()
  await dialog.getByRole('button', { name: 'Remove security' }).click()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(table.getByRole('link')).toHaveText(['BHP'])
  await page.reload()
  await expect(table.getByRole('link')).toHaveText(['BHP'])
  await page.getByRole('link', { name: 'Price alert emails' }).click()
  await expect(page).toHaveURL('/account#price-alert-emails')
  await expect(page.locator('#price-alert-emails')).toBeFocused()
  await expect(page.getByRole('switch', { name: 'Price alert emails' })).toBeInViewport()
})
