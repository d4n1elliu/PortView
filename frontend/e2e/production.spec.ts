import { expect, holdNextRequest, test } from './fixtures.ts'

test.describe('public link previews', () => {
  test.use({ javaScriptEnabled: false })

  for (const [path, file, title, alt] of [
    ['/', 'portview-landing-preview.png', /PortView.*Australian Shares/, /landing page/i],
    ['/demo', 'portview-preview.png', /PortView.*Demo/, /demo dashboard/i],
  ] as const) {
    test(`${path} serves its own preview without JavaScript`, async ({ page }) => {
      const meta = (name: string) => page.locator(`head meta[property="og:${name}"]`)
      const image = new URL(file, 'https://portview.dev/')
      const response = await page.goto(path)
      expect(response?.status()).toBe(200)
      await expect(meta('url')).toHaveAttribute('content', 'https://portview.dev' + path)
      await expect(meta('title')).toHaveAttribute('content', title)
      await expect(meta('description')).toHaveAttribute('content', /\S/)
      await expect(meta('image')).toHaveAttribute('content', image.href)
      await expect(meta('image:alt')).toHaveAttribute('content', alt)
      await expect(meta('image:type')).toHaveAttribute('content', 'image/png')
      await expect(meta('image:width')).toHaveAttribute('content', '1200')
      await expect(meta('image:height')).toHaveAttribute('content', '627')

      const preview = await page.request.get(image.pathname)
      expect(preview.status()).toBe(200)
      expect(preview.headers()['content-type']).toBe('image/png')
      const png = await preview.body()
      expect(png.length).toBeLessThan(5_000_000)
      expect(png.readUInt32BE(16)).toBe(1200)
      expect(png.readUInt32BE(20)).toBe(627)
    })
  }
})

test('ledger controls stay in place while summaries load', async ({ page, signIn }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/cash')
  const resume = await holdNextRequest(page, '**/api/cash?*')
  const audit = page.getByRole('link', { name: 'Audit history' })
  try {
    await signIn()
    await expect(page.getByText('Loading cash…')).toBeVisible()
    await expect(audit).toHaveCount(0)
  } finally {
    resume()
  }
  await expect(audit).toBeVisible()

  for (const [section, heading, summary] of [
    ['trades', 'Trade records', 'Trade activity'],
    ['income', 'Payment history', 'Income summary'],
  ]) {
    const ledger = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: heading }) })
    const overview = page.getByRole('region', { name: summary })
    const top = async (width: number) => {
      await page.setViewportSize({ width, height: 800 })
      return (await ledger.boundingBox())!.y
    }
    const release = await holdNextRequest(page, '**/api/' + section + '?*')
    const positions = new Map<number, number>()
    try {
      await page.goto('/' + section)
      await expect(page.getByText('Loading ' + section + '…')).toBeVisible()
      await expect(overview).toHaveCount(0)
      if (section === 'income') await expect(audit).toHaveCount(0)
      for (const width of [1280, 390]) positions.set(width, await top(width))
    } finally {
      release()
    }
    await expect(overview).toBeVisible()
    if (section === 'income') await expect(audit).toBeVisible()
    for (const [width, before] of positions) {
      expect(Math.abs((await top(width)) - before)).toBeLessThan(12)
    }
  }
})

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
