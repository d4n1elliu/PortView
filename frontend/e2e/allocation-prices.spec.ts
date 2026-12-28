import { checkAccessibility } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('stale prices keep the allocation available for review and block projections', async ({
  page,
  signIn,
}) => {
  await page.goto('/allocation?currency=AUD')
  await signIn('analyst')
  await expect(page.getByText('Rebalance preview unavailable')).toBeVisible()
  const table = page.getByRole('table', { name: 'Portfolio weights' })
  await page.getByRole('button', { name: /Price issues/ }).click()
  await expect(table.getByRole('link', { name: 'BHP' })).toHaveAttribute('href', '/securities/BHP')
  await expect(table.getByText('Cash')).toHaveCount(0)
  await page.getByRole('button', { name: 'Preview targets' }).click()
  await page.getByLabel('BHP (%)').fill('60')
  await page.getByRole('button', { name: 'Preview rebalance' }).click()
  await expect(page.getByText('Unsaved preview')).toBeVisible()
  await expect(table.getByText('60%')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save targets' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Projected' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Price scenarios' }).click()
  await expect(page.getByText(/Price scenarios need current prices/)).toBeVisible()
  await expect(page.getByLabel('Scenario results')).toHaveCount(0)
  await checkAccessibility(page)
})
