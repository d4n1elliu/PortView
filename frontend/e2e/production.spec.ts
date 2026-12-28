import { expect, test } from './fixtures.ts'

test('bookmarks revalidate the app shell and only versioned assets are immutable', async ({
  page,
}) => {
  const shell = await page.goto('/reports?frequency=monthly')
  expect(shell?.status()).toBe(200)
  expect(shell?.headers()['cache-control']).toBe('no-cache')
  await expect(page.getByRole('heading', { name: 'Sign in', level: 1 })).toBeVisible()

  const assets = await page
    .locator('script[type=module][src], link[rel=stylesheet]')
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('src') ?? node.getAttribute('href')!),
    )
  expect(assets.length).toBeGreaterThanOrEqual(2)
  for (const asset of assets) {
    const response = await page.request.get(asset)
    expect(response.ok()).toBe(true)
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable')
  }

  const missing = await page.request.get('/assets/missing-12345678.js')
  expect(missing.status()).toBe(404)
  expect(missing.headers()['cache-control'] ?? '').not.toContain('immutable')

  for (const path of ['/favicon.svg', '/api/health/db']) {
    const response = await page.request.get(path)
    expect(response.ok()).toBe(true)
    expect(response.headers()['cache-control'] ?? '').not.toContain('immutable')
  }
})
