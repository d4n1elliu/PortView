import type { Locator } from '@playwright/test'

import { expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ portfolio: 'research', reducedMotion: 'reduce', trace: 'off', screenshot: 'off' })

async function expectAligned(control: Locator, neighbour: Locator) {
  await expect(control).toBeVisible()
  await expect(neighbour).toBeVisible()
  const a = (await control.boundingBox())!
  const b = (await neighbour.boundingBox())!
  expect(Math.abs(a.y - b.y)).toBeLessThan(1)
  expect(a.height).toBe(b.height)
  return a
}

async function expectCentredIcon(button: Locator, neighbour: Locator) {
  const box = await expectAligned(button, neighbour)
  const icon = (await button.locator('svg').boundingBox())!
  expect(box.width).toBe(box.height)
  expect(icon.width).toBeGreaterThanOrEqual(16)
  expect(icon.width).toBe(icon.height)
  expect(Math.abs(box.x + box.width / 2 - icon.x - icon.width / 2)).toBeLessThan(1)
  expect(Math.abs(box.y + box.height / 2 - icon.y - icon.height / 2)).toBeLessThan(1)
}

test('the Holdings direction button stays square when the sort field shrinks', async ({
  page,
  signIn,
}) => {
  await page.goto('/holdings')
  await signIn()
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  const field = page.getByRole('combobox', { name: 'Sort by' })
  await expect(field).toHaveValue('ticker')
  for (const width of [1360, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await expectCentredIcon(page.getByRole('button', { name: 'Sort descending' }), field)
    await expectNoHorizontalOverflow(page.locator('html'))
  }
})

test('refresh and both sort directions stay centred beside their controls', async ({
  page,
  signIn,
}) => {
  await page.goto('/research?layout=cards')
  await signIn()
  const refresh = page.getByRole('button', { name: 'Refresh library' })
  const upload = page.getByRole('button', { name: 'Upload research' })
  const field = page.getByRole('combobox', { name: 'Sort by' })
  const ascending = page.getByRole('button', { name: 'Sort ascending' })
  const descending = page.getByRole('button', { name: 'Sort descending' })
  await expect(refresh).toBeEnabled()
  for (const width of [1360, 640, 320]) {
    await page.setViewportSize({ width, height: 800 })
    if (width === 320) await page.getByRole('button', { name: /Filters and sort/ }).click()
    else await expectAligned(field, page.getByRole('group', { name: 'Library layout' }))
    await expectCentredIcon(refresh, upload)
    await expectCentredIcon(ascending, field)
    await ascending.press('Enter')
    await expectCentredIcon(descending, field)
    await descending.press('Enter')
    await expect(ascending).toBeVisible()
    await expectNoHorizontalOverflow(page.locator('html'))
  }
})

test('page links line up with adjacent buttons and support keyboard navigation', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn()
  const catalogue = page.getByRole('link', { name: 'Security catalogue' })
  const importCsv = page.getByRole('button', { name: 'Import CSV' })
  await expectAligned(catalogue, importCsv)
  await expectAligned(importCsv, page.getByRole('button', { name: 'Record trade' }))
  await expect(catalogue).toHaveCSS('text-decoration-line', 'none')
  await expect(catalogue).toHaveCSS('border-top-width', '1px')
  await catalogue.press('Enter')
  await expect(page).toHaveURL('/securities')

  await page.goto('/dashboard')
  const health = page.getByRole('region', { name: 'Portfolio health' })
  const quality = health.getByRole('link', { name: 'Data quality' })
  await expectAligned(quality, health.getByRole('button', { name: /^View (alerts|checks)$/ }))
  await expect(quality).toHaveCSS('text-decoration-line', 'none')
  await expect(quality).toHaveCSS('border-top-width', '1px')
  await quality.press('Enter')
  await expect(page).toHaveURL('/portfolio/data-quality')
})
