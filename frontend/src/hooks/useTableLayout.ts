import { useState } from 'react'

import { useMediaQuery } from './useMediaQuery'

export const LAYOUTS = ['Table', 'Cards'] as const
type Layout = (typeof LAYOUTS)[number]

export function useTableLayout() {
  const smallScreen = useMediaQuery('(width < 80rem)')
  const [choice, setChoice] = useState<Layout | null>(null)
  return [choice ?? (smallScreen ? 'Cards' : 'Table'), setChoice] as const
}
