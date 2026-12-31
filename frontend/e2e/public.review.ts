import { expect, test, type APIResponse } from '@playwright/test'

import {
  checkAccessibility,
  expectIntactAmount,
  expectNoHorizontalOverflow,
} from './accessibility.ts'

const origin = 'https://portview.dev'
const pages = new Map([
  ['/', 'See what drives your returns.'],
  ['/demo', 'Demo portfolio'],
  ['/login', 'Sign in'],
  ['/create-account', 'Create account'],
  ['/forgot-password', 'Forgot password?'],
  ['/reset-password', 'Reset your password'],
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Use'],
  ['/disclaimer', 'Financial Disclaimer'],
])
const staticFile = /^\/assets\/[\w-]+\.(js|css|svg|woff2)$/

test('review the deployed public pages and read-only demo', async ({ context, page, request }) => {
  const failures: string[] = []
  const files = new Map<string, Promise<APIResponse>>()
  page.on('pageerror', (error) => failures.push(error.message))
  await context.routeWebSocket('**/*', (socket) => {
    failures.push('Blocked unexpected WebSocket')
    return socket.close()
  })

  // Serve only anonymous static GETs. Never forward browser headers, cookies or form data.
  await context.route('**/*', async (route) => {
    const req = route.request()
    const { origin: host, pathname: path, search } = new URL(req.url())
    const session = path === '/api/auth/me'
    const allowed = session || pages.has(path) || path === '/favicon.svg' || staticFile.test(path)
    if (host !== origin || req.method() !== 'GET' || search || !allowed) {
      failures.push(`Blocked unexpected ${req.method()} ${req.resourceType()}`)
      return route.abort()
    }
    if (session) return route.fulfill({ status: 401, json: {} })

    const file = files.get(path) ?? request.get(origin + path, { maxRedirects: 0 })
    files.set(path, file)
    const response = await file
    if (response.status() !== 200) {
      failures.push(`${path} returned ${response.status()}`)
      return route.abort()
    }
    return route.fulfill({ response })
  })

  for (const [path, title] of pages) {
    await test.step(path, async () => {
      const response = await page.goto(origin + path)
      expect(response?.headers()['cache-control']).toContain('no-cache')
      if (path === '/' || path === '/demo') {
        await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
          'content',
          origin + path,
        )
      }
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
      for (const width of [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320]) {
        await test.step(`${width}px`, async () => {
          await page.setViewportSize({ width, height: 844 })
          await expectNoHorizontalOverflow(page.locator('html'))
          if (path === '/') {
            await expectIntactAmount(page.getByText('$100,920.00', { exact: true }))
            await expectIntactAmount(page.getByText('$6,500.00', { exact: true }))
          }
          if (width === 1440 || width === 320) await checkAccessibility(page)
        })
      }
      await page.addStyleTag({ content: 'html { font-size: 200% }' })
      await expectNoHorizontalOverflow(page.locator('html'))
      expect(failures).toEqual([])
    })
  }

  await test.step('Follow the demo walkthrough in the README', async () => {
    await page.goto(origin)
    await page.getByRole('link', { name: 'Explore demo' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Demo portfolio', level: 1 })).toBeFocused()
    const chart = page.getByRole('img', { name: /Portfolio value in AUD/ })
    await expect(chart.locator('canvas').first()).toBeVisible()
    await page.getByRole('button', { name: 'Losers' }).press('Enter')
    const position = page.getByRole('listitem').filter({ hasText: 'Westgate Stores' })
    await position.locator('summary').press('Enter')
    const value = (label: string) =>
      position.locator('dl > div').filter({ hasText: label }).locator('dd')
    await expect(value('Average cost')).toBeVisible()
    await expect(value('Average cost')).toHaveText('$39.00')
    await expect(value('Last price')).toHaveText('$36.20')
    await expect(page.locator('form, input')).toHaveCount(0)
    await checkAccessibility(page)
    expect(failures).toEqual([])
  })
})
