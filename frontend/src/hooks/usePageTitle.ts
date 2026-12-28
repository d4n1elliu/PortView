import { useLayoutEffect } from 'react'

import { APP_NAME } from '../config'

export function usePageTitle(title?: string) {
  useLayoutEffect(() => {
    if (!title) return
    const previous = document.title
    document.title = `${title} | ${APP_NAME}`
    return () => {
      document.title = previous
    }
  }, [title])
}
