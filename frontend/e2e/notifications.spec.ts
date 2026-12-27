import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('the inbox shares read status with Watchlist and other sessions without resolving alerts', async ({
  page,
  request,
  stack,
}) => {
  const email = 'inbox@example.org'
  const bell = page.getByRole('button', { name: /^Notifications/ })
  const history = page.getByRole('list', { name: 'Notification history' })
  const category = page.getByLabel('Filter notifications by category')
  const unreadOnly = page.getByLabel('Unread only')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/notifications')
  await expect(bell).toHaveCount(0)
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(stack.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/notifications')
  await expect(bell).toHaveAccessibleName('Notifications, 6 unread')
  await expect(history.getByRole('listitem')).toHaveCount(6)
  await expect(history.getByRole('link', { name: 'View report' })).toHaveAttribute(
    'href',
    '/reports?frequency=weekly&on=2025-02-09',
  )
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)

  await bell.press('Enter')
  const preview = page.getByRole('list', { name: 'Recent notifications' })
  await expect(preview.getByRole('listitem')).toHaveCount(5)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.keyboard.press('Tab')
  await expect(preview.getByRole('link').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(bell).toBeFocused()
  await expect(preview).toHaveCount(0)
  await expect(bell).toHaveAccessibleName('Notifications, 6 unread')

  await category.selectOption('watchlist')
  await expect(history.getByRole('listitem')).toHaveCount(1)
  await checkAccessibility(page)
  await history.getByRole('button', { name: /^Mark as read for BHP reached/ }).press('Enter')
  await expect(bell).toHaveAccessibleName('Notifications, 5 unread')
  await expect(history.getByRole('button', { name: /^Mark as unread/ })).toBeFocused()
  await expect(
    await request.post('/api/auth/login', { data: { email, password: stack.password } }),
  ).toBeOK()
  const alerts = await request.get('/api/watchlist/alerts')
  await expect(alerts).toBeOK()
  expect(await alerts.json()).toMatchObject({ unread: 0, items: [{ is_read: true }] })
  await history.getByRole('button', { name: /^Mark as unread/ }).click()
  await expect(bell).toHaveAccessibleName('Notifications, 7 unread')
  const { items } = await (await request.get('/api/watchlist/alerts?unread_only=true')).json()
  expect(items).toHaveLength(1)
  await expect(
    await request.post('/api/watchlist/alerts/read', { data: { ids: [items[0].id] } }),
  ).toBeOK()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(history.getByRole('button', { name: /^Mark as unread/ })).toBeVisible()
  await expect(bell).toHaveAccessibleName('Notifications, 6 unread')
  await bell.click()
  await page.getByRole('link', { name: 'View all notifications' }).click()
  await expect(category).toHaveValue('')
  await expect(history.getByRole('listitem')).toHaveCount(7)

  await page.setViewportSize({ width: 1280, height: 800 })
  await category.selectOption('health')
  await unreadOnly.check()
  await expect(history.getByRole('listitem')).toHaveCount(3)
  await page.getByRole('button', { name: /Mark all .*health/i }).click()
  await expect(page.getByText('No unread notifications.')).toBeVisible()
  await expect(page.getByRole('status')).toBeFocused()
  await expect(bell).toHaveAccessibleName('Notifications, 3 unread')
  expect((await (await request.get('/api/portfolio/health/alerts')).json()).active).toBe(2)
  await category.selectOption('')
  await expect(history.getByRole('listitem')).toHaveCount(3)
  await page.getByRole('button', { name: 'Mark all as read', exact: true }).click()
  await expect(bell).toHaveAccessibleName('Notifications, 0 unread')
  await expect(page.getByText('No unread notifications.')).toBeVisible()
  await page.reload()
  await expect(bell).toHaveAccessibleName('Notifications, 0 unread')
  await expect(history.getByRole('listitem')).toHaveCount(7)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await history.getByRole('link', { name: 'Review security activity' }).first().click()
  await expect(page).toHaveURL('/account#security-activity')
  await expect(page.locator('#security-activity')).toBeFocused()
  await expect(page.locator('#security-activity')).toBeInViewport()
  await bell.click()
  await page.getByRole('link', { name: 'View all notifications' }).click()
  await expect(page).toHaveURL('/notifications')
  await expect(history.getByRole('listitem')).toHaveCount(7)
})
