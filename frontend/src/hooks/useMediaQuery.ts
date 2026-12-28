import { useCallback, useMemo, useSyncExternalStore } from 'react'

export function useMediaQuery(query: string) {
  const media = useMemo(() => globalThis.matchMedia?.(query), [query])
  const subscribe = useCallback(
    (update: () => void) => {
      media?.addEventListener('change', update)
      return () => media?.removeEventListener('change', update)
    },
    [media],
  )
  return useSyncExternalStore(subscribe, () => media?.matches ?? false)
}
