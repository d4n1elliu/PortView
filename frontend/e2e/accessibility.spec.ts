import { expect, test } from './fixtures.ts'

test.use({ viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' })

test('wide positions scroll by keyboard and drop the extra tab stop when they fit', async ({
  page,
  signIn,
}) => {
  await page.goto('/holdings')
  await signIn()
  const name = 'Portfolio positions'
  const region = page.getByRole('region', { name })
  const table = page.getByRole('table', { name })
  const sort = table.getByRole('button', { name: 'Security' })
  await expect(region).toHaveAccessibleDescription(/Scroll horizontally/)
  await sort.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(region).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  await page.keyboard.press('Tab')
  await expect(sort).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(table.getByRole('columnheader', { name: 'Security' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(region).toHaveCount(0)
  await expect(table).toBeVisible()
  await expect(table.locator('..')).not.toHaveAttribute('tabindex')
})

test('expanding valuations makes a wide table reachable without a mouse', async ({
  page,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn()
  const summary = page.getByText('Valuations by date')
  await summary.focus()
  await page.keyboard.press('Enter')
  const region = page.getByRole('region', { name: 'Portfolio values and daily transfers in AUD' })
  await expect(region).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(region).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
})
