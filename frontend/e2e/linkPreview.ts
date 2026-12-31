import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const publicOrigin = 'https://portview.dev'

const previews = {
  '/': {
    file: 'portview-landing-preview.png',
    title: /PortView.*Australian Shares/,
    alt: /landing page/i,
  },
  '/demo': { file: 'portview-demo-preview.png', title: /PortView.*Demo/, alt: /demo dashboard/i },
}

export async function checkLinkPreview(
  page: Page,
  request: APIRequestContext,
  path: keyof typeof previews,
  origin: string,
) {
  const { file, title, alt } = previews[path]
  const meta = (name: string) => page.locator(`head meta[property="og:${name}"]`)
  await expect(meta('url')).toHaveAttribute('content', publicOrigin + path)
  await expect(meta('title')).toHaveAttribute('content', title)
  await expect(meta('description')).toHaveAttribute('content', /\S/)
  await expect(meta('image')).toHaveAttribute('content', publicOrigin + '/' + file)
  await expect(meta('image:alt')).toHaveAttribute('content', alt)
  await expect(meta('image:type')).toHaveAttribute('content', 'image/png')
  await expect(meta('image:width')).toHaveAttribute('content', '1200')
  await expect(meta('image:height')).toHaveAttribute('content', '627')

  // Fetch the known asset from the site under test, never a URL supplied by the page.
  const preview = await request.get(origin + '/' + file, { maxRedirects: 0 })
  expect(preview.status()).toBe(200)
  expect(preview.headers()['content-type']).toBe('image/png')
  const png = await preview.body()
  expect(png.length).toBeLessThan(5_000_000)
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(png.readUInt32BE(16)).toBe(1200)
  expect(png.readUInt32BE(20)).toBe(627)
}
