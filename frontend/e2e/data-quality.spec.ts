import { checkAccessibility } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('an analyst can recheck stored prices and return from the security page', async ({
  page,
  signIn,
}) => {
  await page.goto('/portfolio/data-quality')
  await signIn('analyst')
  await expect(page).toHaveURL('/portfolio/data-quality')
  await expect(page.getByText('Stale price', { exact: true })).toBeVisible()
  await expect(page.getByText(/03 Feb 2025/)).toBeVisible()
  await expect(page.getByRole('link', { name: /in catalogue/ })).toHaveCount(0)
  const warnings = page.getByRole('button', { name: 'Warnings 1' })
  const query = page.getByRole('searchbox', { name: 'Search issues' })
  await warnings.press('Enter')
  await query.fill('bhp.AX')
  await page.route('**/api/portfolio/data-quality', (route) => route.fulfill({ status: 503 }), {
    times: 1,
  })
  await page.getByRole('button', { name: 'Recheck' }).click()
  await expect(page.getByRole('alert')).toContainText('Could not check the portfolio')
  await expect(page.getByText('Stale price', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(warnings).toHaveAttribute('aria-pressed', 'true')
  await expect(query).toHaveValue('bhp.AX')
  const prices = page.getByRole('button', { name: 'Prices 1' })
  await prices.press('Enter')
  await expect(prices).toHaveAttribute('aria-pressed', 'true')
  await checkAccessibility(page)
  const history = page.getByRole('link', { name: 'View BHP prices' })
  await history.press('Enter')
  await expect(page).toHaveURL('/securities/BHP')
  await page.getByRole('link', { name: 'Back to data quality' }).click()
  await expect(history).toBeFocused()
  await expect(query).toHaveValue('bhp.AX')
  await expect(warnings).toHaveAttribute('aria-pressed', 'true')
  await expect(prices).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/no longer flagged/)).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to dashboard' }).click()
  await page.getByRole('link', { name: 'Data quality', exact: true }).click()
  await expect(page.getByText('1 issue to review')).toBeVisible()
  await expect(query).toHaveValue('')
})

test('a portfolio manager can trace a stale valuation to the price blocking returns', async ({
  page,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn('pm')
  await page.getByRole('link', { name: 'Review current price issues' }).click()
  await expect(page.getByRole('checkbox', { name: 'Blocks returns' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Prices 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('link', { name: 'View BHP prices' })).toBeVisible()
  await expect(page.getByRole('link', { name: /in catalogue/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Recheck' }).click()
  await expect(page.getByText('No issues opened or cleared since the last check.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search issues' })).toBeFocused()
  await expect(page.getByRole('checkbox', { name: 'Blocks returns' })).not.toBeChecked()
})

test('Operations can find a stale price and check its catalogue entry', async ({
  page,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn()
  await expect(page.getByRole('link', { name: 'Data quality', exact: true })).toBeVisible()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('dialog', { name: 'Search PortView' })
  await search.getByRole('combobox').fill('stale prices')
  await search.getByRole('option', { name: /Data quality/ }).click()
  const catalogue = page.getByRole('link', { name: 'Check BHP in catalogue' })
  await catalogue.click()
  await expect(page.getByRole('searchbox', { name: 'Search securities' })).toHaveValue('BHP')
  const bhp = page.getByRole('link', { name: 'BHP', exact: true })
  await bhp.click()
  await page.getByRole('link', { name: 'Back to catalogue' }).click()
  await expect(bhp).toBeFocused()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search securities' })).toHaveValue('')
  await page.getByRole('link', { name: 'Back to data quality' }).click()
  await expect(catalogue).toBeFocused()
  await expect(page.getByText('Stale price', { exact: true })).toBeVisible()
})
