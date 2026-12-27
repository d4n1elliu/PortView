import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ portfolio: 'empty', trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('compare a cash-only portfolio with a whole-unit rebalance on mobile and desktop', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/allocation')
  await signIn()
  await expect(page.getByText('Rebalance preview unavailable')).toBeVisible()
  const funding = await page.request.post('/api/cash', {
    data: { kind: 'deposit', currency: 'AUD', effective_date: '2025-01-02', amount: '1000' },
  })
  await expect(funding).toBeOK()
  const { id } = await funding.json()
  try {
    await page.getByRole('button', { name: 'Refresh' }).click()
    const summary = page.getByRole('region', { name: 'AUD allocation summary' })
    await expect(summary.getByRole('button', { name: /Cash/ })).toContainText('100%')
    const preview = page.getByRole('button', { name: 'Preview targets' })
    await preview.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Allocation targets · AUD' })
    await dialog.getByLabel('Add security').selectOption('BHP')
    await expect(dialog.getByLabel('BHP (%)')).toBeFocused()
    await dialog.getByLabel('BHP (%)').fill('50')
    await expect(dialog.getByText('Cash target 50%')).toBeVisible()
    await expectNoHorizontalOverflow(dialog)
    await checkAccessibility(page)
    await dialog.getByRole('button', { name: 'Preview rebalance' }).click()
    await expect(page.getByText('Unsaved preview')).toBeVisible()
    await expect(page.getByLabel('Currency')).toBeDisabled()
    const cards = page.getByRole('list', { name: 'Portfolio weights' })
    await expect(cards.getByText('49.5%')).toBeVisible()
    await summary.getByRole('button', { name: 'Projected' }).press('Enter')
    await expect(summary.getByRole('button', { name: /Cash/ })).toContainText('50.5%')
    await summary.getByRole('button', { name: /BHP/ }).press('Enter')
    await expect(summary.getByRole('button', { name: /BHP/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByLabel('Position filter').selectOption('Underweight')
    await expect(cards.getByRole('listitem')).toHaveCount(1)
    await page.getByLabel('Sort by').selectOption('drift')
    await expectNoHorizontalOverflow(page.locator('html'))
    await checkAccessibility(page)

    await page.setViewportSize({ width: 1280, height: 820 })
    const table = page.getByRole('table', { name: 'Portfolio weights' })
    await expect(table.getByRole('columnheader', { name: 'Drift' })).toHaveAttribute(
      'aria-sort',
      'descending',
    )
    await expect(table.getByRole('row')).toHaveCount(2)
    await page.getByRole('link', { name: 'Review 1 trade' }).press('Enter')
    const rebalance = page.getByRole('region', { name: 'Rebalance preview' })
    await expect(rebalance).toBeFocused()
    await expect(rebalance.getByText('11 × $45.00')).toBeVisible()
    await expect(rebalance.getByText('$505.00 · 50.5%')).toBeVisible()
    await page.getByRole('button', { name: 'Price scenarios' }).click()
    await expect(page.getByLabel('Scenario results').getByText('$950.50')).toBeVisible()
    await checkAccessibility(page)
    await page.getByRole('button', { name: 'Discard preview' }).click()
    await expect(page.getByText(/holds only cash/)).toBeVisible()
    await page.reload()
    await expect(preview).toBeVisible()
    await expect(table.getByRole('link')).toHaveCount(0)
  } finally {
    const cleanup = await page.request.post('/api/cash/' + id + '/void', {
      data: { reason: 'Restore empty portfolio' },
    })
    await expect(cleanup).toBeOK()
  }
})
