import { useState, useSyncExternalStore } from 'react'

export const LAYOUTS = ['Table', 'Cards'] as const
type Layout = (typeof LAYOUTS)[number]

const compact = globalThis.matchMedia?.('(width < 80rem)')

function subscribe(update: () => void) {
  compact?.addEventListener('change', update)
  return () => compact?.removeEventListener('change', update)
}

export function usePositionLayout() {
  const smallScreen = useSyncExternalStore(subscribe, () => compact?.matches ?? false)
  const [choice, setChoice] = useState<Layout | null>(null)
  return [choice ?? (smallScreen ? 'Cards' : 'Table'), setChoice] as const
}
