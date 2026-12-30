import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page } from '@playwright/test'

export async function expectNoHorizontalOverflow(container: Locator) {
  await expect.poll(() => container.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
}

export async function expectTableScroll(page: Page, label: string) {
  const region = page.getByRole('region', { name: label, exact: true })
  const root = page.locator('html')
  await expect(region).toBeVisible()
  await expectNoHorizontalOverflow(root)
  await region.press('ArrowRight')
  await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  await expect(root).toHaveJSProperty('scrollLeft', 0)
}

export async function checkAccessibility(page: Page) {
  await expect(page.locator('main')).toHaveCSS('opacity', '1')
  const { violations } = await new AxeBuilder({ page }).analyze()
  const issues = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => ({ id, target, failureSummary })),
  )
  expect(issues).toEqual([])
}
