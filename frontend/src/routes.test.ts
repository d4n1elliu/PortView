import { describe, expect, it } from 'vitest'

import { ROUTES, pagesFor, researchDocumentPath, returnPage, securityPath } from './routes'

describe('returnPage', () => {
  it('restores catalogue filters through sign-in without unrelated redirect parameters', () => {
    expect(
      returnPage({
        from: '/securities',
        search: '?q=bhp.ax&status=review&layout=cards&next=//other',
      }),
    ).toEqual({
      path: '/securities?q=bhp.ax&status=review&layout=cards',
      label: 'Security catalogue',
    })
  })

  it('restores a ticker without carrying unrelated query parameters or paths', () => {
    expect(returnPage({ from: '/securities/bhp', search: '?next=//other', hash: '#test' })).toEqual(
      {
        path: '/securities/BHP',
        label: 'BHP',
      },
    )
    expect(returnPage({ from: '/securities/../account' })).toBeUndefined()
    expect(returnPage({ from: '/securities/BHP%2Ftest' })).toBeUndefined()
    expect(returnPage({ from: '/securities/1234567890123' })).toBeUndefined()
  })

  it('restores only valid document and passage destinations after sign-in', () => {
    const from = '/research/12'
    expect(returnPage({ from, search: '?next=//other', hash: '#chunk-5' })?.path).toBe(
      '/research/12#chunk-5',
    )
    expect(returnPage({ from, hash: '#chunk-3/other' })?.path).toBe(from)
    expect(returnPage({ from: '/research/../other' })).toBeUndefined()
    expect(returnPage({ from: '/research/0' })).toBeUndefined()
    expect(returnPage({ from: '/research/2//else' })).toBeUndefined()
  })

  it('preserves a filtered library and ignores unrelated parameters after sign-in', () => {
    const from = ROUTES.research
    const search = '?q=copper+ore&ticker=BHP&format=pdf&sort=title&order=asc&page=2&layout=cards'
    expect(returnPage({ from, search: search + '&next=/other' })?.path).toBe(from + search)
    expect(
      returnPage({
        from,
        search: '?ticker=//bad&format=misc&page=-3&date_to=2025-02-29&sort=constructor',
      })?.path,
    ).toBe(from)
  })

  it.each([ROUTES.holdings, ROUTES.trades])('keeps only valid private view IDs on %s', (from) => {
    const id = '8e63caae-2d52-4bf3-b77f-d6e340cdc635'
    expect(returnPage({ from, search: '?view=' + id + '&record=BHP&closed=1' })?.path).toBe(
      from + '?view=' + id,
    )
    expect(returnPage({ from, search: '?view=//example.org' })?.path).toBe(from)
    expect(returnPage({ from, search: '?view=' + id + '%2F..' })?.path).toBe(from)
  })

  it('keeps recognised account links through sign-in and drops unknown fragments', () => {
    expect(returnPage({ from: ROUTES.account, hash: '#health-alerts' })?.path).toBe(
      '/account#health-alerts',
    )
    expect(returnPage({ from: ROUTES.account, hash: '#other' })?.path).toBe('/account')
    expect(returnPage({ from: ROUTES.account, hash: '#security-activity' })?.path).toBe(
      '/account#security-activity',
    )
    expect(returnPage({ from: ROUTES.account, hash: '#price-alert-emails' })?.path).toBe(
      '/account#price-alert-emails',
    )
    expect(returnPage({ from: ROUTES.notifications, search: '?next=//example.com' })).toEqual({
      path: '/notifications',
      label: 'Notifications',
    })
    expect(
      returnPage({
        from: ROUTES.notificationPreferences,
        search: '?mute=security',
        hash: '#other',
      }),
    ).toEqual({
      path: '/notifications/preferences',
      label: 'Notification preferences',
    })
  })

  it('preserves only the unread filter when returning to price alerts', () => {
    const from = ROUTES.priceAlerts
    expect(returnPage({ from, search: '?unread=1' })?.path).toBe('/watchlist/alerts?unread=1')
    expect(returnPage({ from, search: '?next=//example.com' })?.path).toBe(from)
  })

  it('accepts a page of this app', () => {
    expect(returnPage({ from: ROUTES.gettingStarted, search: '?next=//example.com' })).toEqual({
      path: '/getting-started',
      label: 'Getting started',
    })
    expect(returnPage({ from: ROUTES.account })?.label).toBe('Account')
    expect(returnPage({ from: ROUTES.dataQuality, search: '?next=//example.com' })).toEqual({
      path: '/portfolio/data-quality',
      label: 'Data quality',
    })
    expect(returnPage({ from: ROUTES.catalogue })?.label).toBe('Security catalogue')
    expect(returnPage({ from: ROUTES.statement })?.label).toBe('Portfolio statement')
    expect(returnPage({ from: ROUTES.healthAlerts })?.label).toBe('Portfolio health alerts')
    expect(returnPage({ from: ROUTES.priceAlerts })?.label).toBe('Price alerts')
    expect(returnPage({ from: ROUTES.holdings })?.label).toBe('Holdings')
  })

  it('refuses anything else, so a sign in cannot lead to another site', () => {
    expect(returnPage({ from: 'https://example.com' })).toBeUndefined()
    expect(returnPage({ from: ROUTES.login })).toBeUndefined()
    expect(returnPage(null)).toBeUndefined()
  })

  it('preserves only statement filters and the report schedule destination through sign-in', () => {
    const from = ROUTES.statement
    const search = '?date_from=2026-03-01&date_to=2026-03-31&currency=USD'
    expect(returnPage({ from, search: search + '&next=//example.org' })?.path).toBe(from + search)
    expect(returnPage({ from, search: '?currency=USD' })?.path).toBe(from)
    expect(returnPage({ from, search: search + '%2F..' })?.path).toBe(from)
    expect(returnPage({ from: ROUTES.account, hash: '#report-emails' })?.path).toBe(
      '/account#report-emails',
    )
  })

  it('keeps the selected period on sign-in and only returns to a PortView report', () => {
    const from = ROUTES.reports
    expect(returnPage({ from, search: '?frequency=monthly&on=2026-03-31&extra=test' })?.path).toBe(
      '/reports?frequency=monthly&on=2026-03-31',
    )
    expect(returnPage({ from, search: '?view=history' })?.path).toBe('/reports?view=history')
    expect(returnPage({ from, search: '?on=//example.com&frequency=other' })?.path).toBe(
      '/reports?frequency=weekly',
    )
  })
})

describe('securityPath', () => {
  it('puts the ticker in the address, keeping it safe for a URL', () => {
    expect(securityPath('BHP')).toBe('/securities/BHP')
    expect(securityPath('A/B')).toBe('/securities/A%2FB')
  })
})

describe('pagesFor', () => {
  function labels(aiEnabled: boolean): string[] {
    return pagesFor({ ai_enabled: aiEnabled }).map((page) => page.label)
  }

  it('leaves out the AI pages while the AI features are off', () => {
    expect(labels(false)).toEqual([
      'Dashboard',
      'Holdings',
      'Watchlist',
      'Allocation',
      'Trades',
      'Income',
      'Cash',
    ])
  })

  it('lists the AI pages once they are on', () => {
    expect(labels(true)).toEqual([
      'Dashboard',
      'Holdings',
      'Watchlist',
      'Allocation',
      'Trades',
      'Income',
      'Cash',
      'Assistant',
      'Research',
    ])
  })
})

describe('researchDocumentPath', () => {
  it('is the address of a document, or of one chunk in it', () => {
    expect(researchDocumentPath(12)).toBe('/research/12')
    expect(researchDocumentPath(12, 3)).toBe('/research/12#chunk-3')
  })
})
